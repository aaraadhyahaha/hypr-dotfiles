/* GlassArea: draws Liquid Glass with a fragment shader at true physical pixels.
 *
 * Why not GtkGLArea: it sizes its framebuffer from the integer scale factor
 * (ceil(1.2) = 2), so at fractional scale its output is rendered at 2x and
 * resampled. GTK's own renderers draw at the fractional scale.
 *
 * So GlassArea is a plain GtkWidget that owns a GdkGLContext, renders into its
 * own GL texture sized round(logical * gdk_surface_get_scale()), wraps it with
 * GdkGLTextureBuilder and appends it in snapshot() at the logical size.
 * Texture row 0 is the top row (GdkGLTexture convention), so the shader uses
 * gl_FragCoord with y pointing down and no flip is needed.
 *
 * Smoke-test stage: the shader draws a physical-pixel test pattern.
 */
#include "glass-area.h"

#include <epoxy/gl.h>

typedef struct {
  GLuint id;
  int width;
  int height;
  gboolean in_use;
} GlassTex;

#define POOL_SIZE 3

struct _GlassArea {
  GtkWidget parent_instance;

  GdkGLContext *context;
  GError *error;
  GLuint program;
  GLuint vao;
  GLuint fbo;
  GLint u_fb_size;

  GlassTex pool[POOL_SIZE];
  GdkTexture *texture; /* last rendered frame */
  gboolean dirty;

  GdkSurface *surface; /* watched for notify::scale */
  gulong scale_handler;

  int fb_width;
  int fb_height;
  double surface_scale;
};

enum { PROP_0, PROP_FB_WIDTH, PROP_FB_HEIGHT, PROP_SURFACE_SCALE, PROP_TEXTURE, N_PROPS };
static GParamSpec *props[N_PROPS];

G_DEFINE_FINAL_TYPE(GlassArea, glass_area, GTK_TYPE_WIDGET)

static const char *VERT_SRC =
    "void main() {\n"
    "  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));\n"
    "  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);\n"
    "}\n";

/* Test pattern in physical pixels, origin top-left:
 *   ring 0 (outermost pixel) red, ring 1 green,
 *   left half: 1px vertical black/white stripes (even x = white),
 *   right half: 1px horizontal stripes (even y = white; catches a y flip). */
static const char *FRAG_SRC =
    "uniform vec2 u_fb_size;\n"
    "out vec4 frag;\n"
    "void main() {\n"
    "  ivec2 p = ivec2(gl_FragCoord.xy);\n"
    "  ivec2 s = ivec2(u_fb_size);\n"
    "  int ring = min(min(p.x, p.y), min(s.x - 1 - p.x, s.y - 1 - p.y));\n"
    "  if (ring == 0) { frag = vec4(1.0, 0.0, 0.0, 1.0); return; }\n"
    "  if (ring == 1) { frag = vec4(0.0, 1.0, 0.0, 1.0); return; }\n"
    "  int bit = p.x < s.x / 2 ? p.x % 2 : p.y % 2;\n"
    "  float v = bit == 0 ? 1.0 : 0.0;\n"
    "  frag = vec4(v, v, v, 1.0);\n"
    "}\n";

/* ---------- GL helpers ---------- */

static GLuint compile_stage(GLenum type, const char *header, const char *src, GError **error) {
  GLuint sh = glCreateShader(type);
  const char *parts[] = {header, src};
  glShaderSource(sh, 2, parts, NULL);
  glCompileShader(sh);
  GLint ok = 0;
  glGetShaderiv(sh, GL_COMPILE_STATUS, &ok);
  if (!ok) {
    char log[2048];
    glGetShaderInfoLog(sh, sizeof log, NULL, log);
    g_set_error(error, G_IO_ERROR, G_IO_ERROR_FAILED, "shader compile: %s", log);
    glDeleteShader(sh);
    return 0;
  }
  return sh;
}

static GLuint build_program(GdkGLContext *ctx, GError **error) {
  const char *header = gdk_gl_context_get_use_es(ctx)
                           ? "#version 300 es\nprecision highp float;\nprecision highp int;\n"
                           : "#version 330 core\n";
  GLuint vs = compile_stage(GL_VERTEX_SHADER, header, VERT_SRC, error);
  if (!vs) return 0;
  GLuint fs = compile_stage(GL_FRAGMENT_SHADER, header, FRAG_SRC, error);
  if (!fs) {
    glDeleteShader(vs);
    return 0;
  }
  GLuint prog = glCreateProgram();
  glAttachShader(prog, vs);
  glAttachShader(prog, fs);
  glLinkProgram(prog);
  glDeleteShader(vs);
  glDeleteShader(fs);
  GLint ok = 0;
  glGetProgramiv(prog, GL_LINK_STATUS, &ok);
  if (!ok) {
    char log[2048];
    glGetProgramInfoLog(prog, sizeof log, NULL, log);
    g_set_error(error, G_IO_ERROR, G_IO_ERROR_FAILED, "program link: %s", log);
    glDeleteProgram(prog);
    return 0;
  }
  return prog;
}

/* ---------- texture pool ---------- */

/* Called by GTK when it no longer needs a frame. No GL calls here: just mark
 * the slot free; the next render reuses or deletes it with our context. */
static void release_texture(gpointer data) {
  GlassTex *t = data;
  t->in_use = FALSE;
}

static GlassTex *acquire_texture(GlassArea *self, int w, int h) {
  GlassTex *pick = NULL;
  for (int i = 0; i < POOL_SIZE; i++) {
    GlassTex *t = &self->pool[i];
    if (t->in_use) continue;
    if (t->id && (t->width != w || t->height != h)) {
      glDeleteTextures(1, &t->id);
      t->id = 0;
    }
    if (!pick || (t->id && !pick->id)) pick = t;
  }
  if (!pick) return NULL; /* all frames still held by GTK */
  if (!pick->id) {
    glGenTextures(1, &pick->id);
    glBindTexture(GL_TEXTURE_2D, pick->id);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, w, h, 0, GL_RGBA, GL_UNSIGNED_BYTE, NULL);
    glBindTexture(GL_TEXTURE_2D, 0);
    pick->width = w;
    pick->height = h;
  }
  return pick;
}

/* ---------- metrics ---------- */

static void set_metrics(GlassArea *self, int w, int h, double scale) {
  GObject *obj = G_OBJECT(self);
  g_object_freeze_notify(obj);
  if (w != self->fb_width) {
    self->fb_width = w;
    g_object_notify_by_pspec(obj, props[PROP_FB_WIDTH]);
  }
  if (h != self->fb_height) {
    self->fb_height = h;
    g_object_notify_by_pspec(obj, props[PROP_FB_HEIGHT]);
  }
  if (scale != self->surface_scale) {
    self->surface_scale = scale;
    g_object_notify_by_pspec(obj, props[PROP_SURFACE_SCALE]);
  }
  g_object_thaw_notify(obj);
}

static double current_scale(GlassArea *self) {
  return self->surface ? gdk_surface_get_scale(self->surface) : 1.0;
}

/* ---------- rendering ---------- */

static GdkTexture *render_frame(GlassArea *self, int fb_w, int fb_h) {
  gdk_gl_context_make_current(self->context);

  GlassTex *slot = acquire_texture(self, fb_w, fb_h);
  if (!slot) return NULL;

  glBindFramebuffer(GL_FRAMEBUFFER, self->fbo);
  glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, slot->id, 0);
  glViewport(0, 0, fb_w, fb_h);
  glDisable(GL_BLEND);
  glUseProgram(self->program);
  glUniform2f(self->u_fb_size, (float)fb_w, (float)fb_h);
  glBindVertexArray(self->vao);
  glDrawArrays(GL_TRIANGLES, 0, 3);
  glBindVertexArray(0);
  glUseProgram(0);
  glBindFramebuffer(GL_FRAMEBUFFER, 0);

  GdkGLTextureBuilder *b = gdk_gl_texture_builder_new();
  gdk_gl_texture_builder_set_context(b, self->context);
  gdk_gl_texture_builder_set_id(b, slot->id);
  gdk_gl_texture_builder_set_width(b, fb_w);
  gdk_gl_texture_builder_set_height(b, fb_h);
  gdk_gl_texture_builder_set_format(b, GDK_MEMORY_R8G8B8A8_PREMULTIPLIED);
  /* GL 3.3 / GLES 3.0 (required by the shaders) always have fence sync. */
  gdk_gl_texture_builder_set_sync(b, glFenceSync(GL_SYNC_GPU_COMMANDS_COMPLETE, 0));
  glFlush();
  slot->in_use = TRUE;
  GdkTexture *tex = gdk_gl_texture_builder_build(b, release_texture, slot);
  g_object_unref(b);
  return tex;
}

static void glass_area_snapshot(GtkWidget *widget, GtkSnapshot *snapshot) {
  GlassArea *self = GLASS_AREA(widget);
  int w = gtk_widget_get_width(widget);
  int h = gtk_widget_get_height(widget);
  if (!self->program || w <= 0 || h <= 0) return;

  double scale = current_scale(self);
  int fb_w = (int)(w * scale + 0.5);
  int fb_h = (int)(h * scale + 0.5);

  if (self->dirty || !self->texture || fb_w != self->fb_width || fb_h != self->fb_height) {
    GdkTexture *tex = render_frame(self, fb_w, fb_h);
    if (tex) {
      g_clear_object(&self->texture);
      self->texture = tex;
      self->dirty = FALSE;
      set_metrics(self, fb_w, fb_h, scale);
    }
  }
  if (!self->texture) return;

  /* fb size == logical size * scale, so GTK maps texels 1:1 onto device
   * pixels. Measured: plain append_texture is pixel-exact here, while
   * append_scaled_texture(NEAREST) blends neighbouring texels. */
  gtk_snapshot_append_texture(snapshot, self->texture, &GRAPHENE_RECT_INIT(0, 0, w, h));
}

/* ---------- lifecycle ---------- */

static void on_scale_changed(GdkSurface *surface, GParamSpec *pspec, GlassArea *self) {
  (void)surface;
  (void)pspec;
  self->dirty = TRUE;
  gtk_widget_queue_draw(GTK_WIDGET(self));
}

static void glass_area_realize(GtkWidget *widget) {
  GTK_WIDGET_CLASS(glass_area_parent_class)->realize(widget);
  GlassArea *self = GLASS_AREA(widget);

  self->surface = gtk_native_get_surface(gtk_widget_get_native(widget));
  self->scale_handler =
      g_signal_connect(self->surface, "notify::scale", G_CALLBACK(on_scale_changed), self);

  g_clear_error(&self->error);
  self->context = gdk_surface_create_gl_context(self->surface, &self->error);
  if (self->context) {
    gdk_gl_context_set_allowed_apis(self->context, GDK_GL_API_GL | GDK_GL_API_GLES);
    if (!gdk_gl_context_realize(self->context, &self->error)) g_clear_object(&self->context);
  }
  if (self->context) {
    gdk_gl_context_make_current(self->context);
    self->program = build_program(self->context, &self->error);
  }
  if (!self->program) {
    g_warning("GlassArea: %s", self->error ? self->error->message : "no GL context");
    return;
  }
  self->u_fb_size = glGetUniformLocation(self->program, "u_fb_size");
  glGenVertexArrays(1, &self->vao);
  glGenFramebuffers(1, &self->fbo);
  self->dirty = TRUE;
}

static void glass_area_unrealize(GtkWidget *widget) {
  GlassArea *self = GLASS_AREA(widget);

  /* Drop our frame first so GTK releases it (marks the slot free). */
  g_clear_object(&self->texture);

  if (self->context) {
    gdk_gl_context_make_current(self->context);
    for (int i = 0; i < POOL_SIZE; i++) {
      /* Slots still held by GTK can't be deleted safely; leaking at most a
       * couple of textures on unrealize is preferable to a use-after-free. */
      if (self->pool[i].id && !self->pool[i].in_use) glDeleteTextures(1, &self->pool[i].id);
      self->pool[i] = (GlassTex){0};
    }
    if (self->fbo) glDeleteFramebuffers(1, &self->fbo);
    if (self->vao) glDeleteVertexArrays(1, &self->vao);
    if (self->program) glDeleteProgram(self->program);
    gdk_gl_context_clear_current();
  }
  self->fbo = self->vao = self->program = 0;
  g_clear_object(&self->context);

  if (self->surface && self->scale_handler) g_signal_handler_disconnect(self->surface, self->scale_handler);
  self->scale_handler = 0;
  self->surface = NULL;

  GTK_WIDGET_CLASS(glass_area_parent_class)->unrealize(widget);
}

static void glass_area_size_allocate(GtkWidget *widget, int w, int h, int baseline) {
  GTK_WIDGET_CLASS(glass_area_parent_class)->size_allocate(widget, w, h, baseline);
  GLASS_AREA(widget)->dirty = TRUE;
}

static void glass_area_finalize(GObject *obj) {
  GlassArea *self = GLASS_AREA(obj);
  g_clear_error(&self->error);
  G_OBJECT_CLASS(glass_area_parent_class)->finalize(obj);
}

static void glass_area_get_property(GObject *obj, guint id, GValue *value, GParamSpec *pspec) {
  GlassArea *self = GLASS_AREA(obj);
  switch (id) {
    case PROP_FB_WIDTH: g_value_set_int(value, self->fb_width); break;
    case PROP_FB_HEIGHT: g_value_set_int(value, self->fb_height); break;
    case PROP_SURFACE_SCALE: g_value_set_double(value, self->surface_scale); break;
    case PROP_TEXTURE: g_value_set_object(value, self->texture); break;
    default: G_OBJECT_WARN_INVALID_PROPERTY_ID(obj, id, pspec);
  }
}

static void glass_area_class_init(GlassAreaClass *klass) {
  GObjectClass *oc = G_OBJECT_CLASS(klass);
  GtkWidgetClass *wc = GTK_WIDGET_CLASS(klass);

  oc->get_property = glass_area_get_property;
  oc->finalize = glass_area_finalize;
  wc->realize = glass_area_realize;
  wc->unrealize = glass_area_unrealize;
  wc->size_allocate = glass_area_size_allocate;
  wc->snapshot = glass_area_snapshot;

  /**
   * GlassArea:fb-width:
   *
   * Width of the rendered texture in physical pixels, as of the last frame.
   */
  props[PROP_FB_WIDTH] = g_param_spec_int("fb-width", NULL, NULL, 0, G_MAXINT, 0,
                                          G_PARAM_READABLE | G_PARAM_STATIC_STRINGS);
  /**
   * GlassArea:fb-height:
   *
   * Height of the rendered texture in physical pixels, as of the last frame.
   */
  props[PROP_FB_HEIGHT] = g_param_spec_int("fb-height", NULL, NULL, 0, G_MAXINT, 0,
                                           G_PARAM_READABLE | G_PARAM_STATIC_STRINGS);
  /**
   * GlassArea:surface-scale:
   *
   * Fractional scale (gdk_surface_get_scale) used for the last frame.
   */
  props[PROP_SURFACE_SCALE] = g_param_spec_double("surface-scale", NULL, NULL, 0, G_MAXDOUBLE, 0,
                                                  G_PARAM_READABLE | G_PARAM_STATIC_STRINGS);
  /**
   * GlassArea:texture:
   *
   * The last rendered frame (for tests).
   */
  props[PROP_TEXTURE] = g_param_spec_object("texture", NULL, NULL, GDK_TYPE_TEXTURE,
                                            G_PARAM_READABLE | G_PARAM_STATIC_STRINGS);
  g_object_class_install_properties(oc, N_PROPS, props);
}

static void glass_area_init(GlassArea *self) { (void)self; }

GtkWidget *glass_area_new(void) { return g_object_new(GLASS_TYPE_AREA, NULL); }

/**
 * glass_area_get_error:
 * @self: a #GlassArea
 *
 * Returns: (nullable) (transfer none): why GL setup failed, or %NULL
 */
const GError *glass_area_get_error(GlassArea *self) { return self->error; }
