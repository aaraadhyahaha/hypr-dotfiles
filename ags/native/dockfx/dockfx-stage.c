/* DockFxStage: draws the dock's minimize effects (widget/dock/Effect.ts says what goes where).
 *
 * Why not GTK: everything a GtkWidget draws waits for the shell's main thread, and that thread also
 * runs JS, its garbage collector, Hyprland queries and the dock itself. One 20 ms job is a visible
 * jump in a 280 ms pour. GTK also compiled its pipelines during the first pour, and needed several
 * hundred clipped texture nodes per frame for the funnel.
 *
 * So the stage has a thread of its own with its own Wayland connection, layer surface and EGL context:
 *  - the genie is one mesh and one fragment shader, edges anti-aliased analytically;
 *  - shaders are compiled and run once when the thread starts, so the first effect costs what the
 *    hundredth does;
 *  - windows are captured straight into memory (ext-image-copy-capture, what `grim -T` uses);
 *  - frames follow the compositor's frame callbacks and are timed for the vblank they will be shown at.
 * The thread sleeps in poll() whenever nothing moves, and the surface exists only during an effect.
 *
 * Methods only queue a command and may be called from the main thread; signals arrive there too.
 * All geometry is DEVICE px of the output, y down.
 */
#define _GNU_SOURCE
#include "dockfx-stage.h"
#include "pour.h"
#include "redraw.h"

#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <GLES3/gl32.h>
#include <GLES2/gl2ext.h>
#include <gdk-pixbuf/gdk-pixbuf.h>
#include <errno.h>
#include <math.h>
#include <poll.h>
#include <string.h>
#include <sys/eventfd.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>
#include <wayland-client.h>
#include <wayland-egl.h>

#include "ext-foreign-toplevel-list-v1.h"
#include "ext-image-capture-source-v1.h"
#include "ext-image-copy-capture-v1.h"
#include "presentation-time.h"
#include "viewporter.h"
#include "wlr-layer-shell-unstable-v1.h"

#define MAX_ROWS 1024
#define MAX_OUTPUTS 8
#define MAX_SHOWN 16
#define MAX_INTERVALS 600
#define CAPTURE_LIMIT 250 /* ms */
#define REDRAW_LIMIT 250  /* a resized window is waited for no longer than this */
#define REDRAW_POLL 8
#define REHEARSAL 6 /* frames: more than a swap chain has buffers */
#define SLIPS 3
#define NO_FORMAT 0xffffffffu /* 0 is ARGB8888 */

typedef enum { CMD_CAPTURE, CMD_REHEARSE, CMD_OPEN, CMD_CLOSE, CMD_WINDOW, CMD_TARGET, CMD_TILE, CMD_SHOW, CMD_POUR, CMD_HOLD, CMD_QUIT } CmdType;

typedef struct {
  CmdType type;
  guint serial;
  float d[8];
  int i[2];
  char *s;
  GBytes *bytes;
} Cmd;

typedef struct {
  struct wl_output *proxy;
  uint32_t global;
  char *name;
  double refresh; /* ms */
} Output;

typedef struct Render Render;

/* a frame on its way to the screen */
typedef struct {
  Render *r;
  struct wp_presentation_feedback *fb;
  guint show;  /* serial to report once it is there */
  guint pour;  /* ditto: the pour's last frame */
  gboolean moving;
} Shown;

/* owned by the thread */
struct Render {
  DockFxStage *stage;
  struct wl_display *dpy;
  struct wl_compositor *compositor;
  struct wl_shm *shm;
  struct zwlr_layer_shell_v1 *layer_shell;
  struct wp_viewporter *viewporter;
  struct wp_presentation *presentation;
  struct ext_image_copy_capture_manager_v1 *copy;
  struct ext_foreign_toplevel_image_capture_source_manager_v1 *sources;
  uint32_t toplevels; /* its global: bound per capture, so title changes never wake the thread */
  Output outputs[MAX_OUTPUTS];

  EGLDisplay egl;
  EGLConfig config;
  EGLContext ctx;
  EGLSurface idle; /* 1x1, current while there is no overlay */
  PFNEGLSWAPBUFFERSWITHDAMAGEKHRPROC swap_damage;
  gboolean aniso;
  GLuint genie, quad, vao, vbo;
  GLint u_view, u_side, u_along, u_src, u_radius, u_alpha, q_view, q_rect, q_alpha;
  GLuint win_tex, tile_tex;
  int win_w, win_h;
  float *mesh;

  struct wl_surface *surface;
  struct zwlr_layer_surface_v1 *layer;
  struct wp_viewport *viewport;
  struct wl_egl_window *native;
  EGLSurface draw;
  struct wl_callback *frame;
  gboolean configured;
  int width, height;
  double refresh;
  Box last; /* what the previous frame covered */
  gboolean fresh;
  Shown shown[MAX_SHOWN];

  Box win, target, tile;
  float radius, end_radius, alpha;
  gboolean scale;
  int side; /* 0 bottom, 1 left, 2 right */
  float t, from, to, hold;
  double ms, elapsed;
  int slips; /* missed vblanks it may still wait out */
  double predicted;  /* when the frame before this one was to be shown */
  double presented;  /* when the last one was */
  gboolean moving, dirty;
  guint show_serial, pour_serial;
  int rehearsal; /* blank frames still to draw */
};

struct _DockFxStage {
  GObject parent;
  float curve[4];
  int wake;
  GThread *thread;
  GMutex lock; /* everything below */
  GQueue cmds;
  GBytes *pixels; /* the last capture, BGRA */
  int pixels_w, pixels_h;
  double intervals[MAX_INTERVALS];
  guint n_intervals;
  guint frames, late, pours;
  double refresh, last_shown;
  double warm_ms, capture_ms, upload_ms;
};

G_DEFINE_FINAL_TYPE(DockFxStage, dock_fx_stage, G_TYPE_OBJECT)

enum { CAPTURED, SHOWN, POURED, FAILED, N_SIGNALS };
static guint signals[N_SIGNALS];

static double now_ms(void) {
  struct timespec ts;
  clock_gettime(CLOCK_MONOTONIC, &ts);
  return ts.tv_sec * 1000.0 + ts.tv_nsec / 1e6;
}

/* ---------- to the main thread ---------- */

typedef struct {
  DockFxStage *stage;
  int signal;
  guint serial;
  int w, h;
} Event;

static gboolean emit_event(gpointer data) {
  Event *e = data;
  if (e->signal == CAPTURED) g_signal_emit(e->stage, signals[CAPTURED], 0, e->serial, e->w, e->h);
  else if (e->signal == FAILED) g_signal_emit(e->stage, signals[FAILED], 0, e->w != 0);
  else g_signal_emit(e->stage, signals[e->signal], 0, e->serial);
  return G_SOURCE_REMOVE;
}

static void free_event(gpointer data) {
  Event *e = data;
  g_object_unref(e->stage);
  g_free(e);
}

static void post(Render *r, int signal, guint serial, int w, int h) {
  Event *e = g_new(Event, 1);
  *e = (Event){g_object_ref(r->stage), signal, serial, w, h};
  g_idle_add_full(G_PRIORITY_HIGH, emit_event, e, free_event);
}

/* ---------- shaders ---------- */

/* the mesh is one strip of rows across the pour; each row carries where the picture's left side is and
 * how wide it is there. The fragment shader finds its own place in the window from that */
static const char *GENIE_VERT =
    "#version 300 es\n"
    "layout(location = 0) in vec4 row;\n" /* along, cross, left, width */
    "uniform vec2 u_view;\n"
    "uniform bool u_side;\n"
    "out highp vec4 v;\n"
    "void main() {\n"
    "  v = row;\n"
    "  vec2 p = u_side ? row.xy : row.yx;\n"
    "  gl_Position = vec4(p.x / u_view.x * 2.0 - 1.0, 1.0 - p.y / u_view.y * 2.0, 0.0, 1.0);\n"
    "}\n";

static const char *GENIE_FRAG =
    "#version 300 es\n"
    "precision highp float;\n"
    "uniform bool u_side;\n"
    "uniform vec2 u_along;\n" /* start, size */
    "uniform vec2 u_src;\n"   /* the window's size: across, along */
    "uniform float u_radius;\n"
    "uniform float u_alpha;\n"
    "uniform sampler2D u_tex;\n"
    "in highp vec4 v;\n"
    "out vec4 color;\n"
    "void main() {\n"
    /* how the sides run, per px along: window y points up in GL, down here */
    "  vec2 run = u_side ? dFdx(v.zw) : -dFdy(v.zw);\n"
    "  float width = max(v.w, 0.001);\n"
    "  vec2 uv = vec2((v.y - v.z) / width, (v.x - u_along.x) / u_along.y);\n"
    "  vec2 across = vec2(1.0 / width, 0.0);\n"
    "  vec2 along = vec2(-(run.x + uv.x * run.y) / width, 1.0 / u_along.y);\n"
    /* distance to the window's rounded outline in its own px, then in screen px */
    "  vec2 p = (uv - 0.5) * u_src;\n"
    "  vec2 q = abs(p) - 0.5 * u_src + u_radius;\n"
    "  vec2 m = max(q, 0.0);\n"
    "  float d = length(m) + min(max(q.x, q.y), 0.0) - u_radius;\n"
    "  vec2 n = m.x > 0.0 && m.y > 0.0 ? normalize(m) : (q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0));\n"
    "  n *= sign(p) * u_src;\n"
    "  float cover = clamp(0.5 - d / max(length(vec2(dot(n, across), dot(n, along))), 1e-6), 0.0, 1.0);\n"
    "  if (cover <= 0.0) discard;\n"
    "  vec2 st = clamp(uv, 0.0, 1.0);\n"
    "  vec4 c = u_side ? textureGrad(u_tex, st.yx, along.yx, across.yx)\n"
    "                  : textureGrad(u_tex, st, across, along);\n"
    "  color = c * (cover * u_alpha);\n"
    "}\n";

static const char *QUAD_VERT =
    "#version 300 es\n"
    "uniform vec2 u_view;\n"
    "uniform vec4 u_rect;\n"
    "out vec2 uv;\n"
    "void main() {\n"
    "  uv = vec2(gl_VertexID & 1, gl_VertexID >> 1);\n"
    "  vec2 p = u_rect.xy + uv * u_rect.zw;\n"
    "  gl_Position = vec4(p.x / u_view.x * 2.0 - 1.0, 1.0 - p.y / u_view.y * 2.0, 0.0, 1.0);\n"
    "}\n";

static const char *QUAD_FRAG =
    "#version 300 es\n"
    "precision highp float;\n"
    "uniform sampler2D u_tex;\n"
    "uniform float u_alpha;\n"
    "in vec2 uv;\n"
    "out vec4 color;\n"
    "void main() { color = texture(u_tex, uv) * u_alpha; }\n";

static GLuint program(const char *vert, const char *frag) {
  GLuint p = glCreateProgram();
  const char *src[2] = {vert, frag};
  GLenum kind[2] = {GL_VERTEX_SHADER, GL_FRAGMENT_SHADER};
  for (int i = 0; i < 2; i++) {
    GLuint s = glCreateShader(kind[i]);
    glShaderSource(s, 1, &src[i], NULL);
    glCompileShader(s);
    glAttachShader(p, s);
    glDeleteShader(s);
  }
  glLinkProgram(p);
  GLint ok = 0;
  glGetProgramiv(p, GL_LINK_STATUS, &ok);
  if (ok) return p;
  char log[1024] = "";
  glGetProgramInfoLog(p, sizeof log, NULL, log);
  g_warning("dockfx: shader: %s", log);
  glDeleteProgram(p);
  return 0;
}

static GLuint new_texture(void) {
  GLuint t;
  glGenTextures(1, &t);
  glBindTexture(GL_TEXTURE_2D, t);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
  return t;
}

/* ---------- the pour ---------- */

static Box join(Box a, Box b) {
  if (a.w <= 0) return b;
  if (b.w <= 0) return a;
  float x = MIN(a.x, b.x), y = MIN(a.y, b.y);
  return (Box){x, y, MAX(a.x + a.w, b.x + b.w) - x, MAX(a.y + a.h, b.y + b.h) - y};
}

static Box grow(Box b, float by) { return (Box){b.x - by, b.y - by, b.w + 2 * by, b.h + 2 * by}; }

static Box draw_window(Render *r, float t, float alpha) {
  const float *curve = r->stage->curve;
  gboolean side = r->side != 0;
  float cw = side ? r->win.h : r->win.w, aw = side ? r->win.w : r->win.h;
  float icw = side ? r->target.h : r->target.w;
  float e = bezier(curve, t), start, size;
  int rows = pour_rows(r->mesh, MAX_ROWS, curve, t, r->win, r->target, r->side, r->scale, &start, &size);
  float lo = INFINITY, hi = -INFINITY;
  for (int i = 0; i <= rows; i++) {
    const float *row = r->mesh + i * 8;
    lo = MIN(lo, row[2]);
    hi = MAX(hi, row[2] + row[3]);
  }
  /* a px of room on every side for the anti-aliased edge */
  for (int i = 0; i <= rows; i++) {
    r->mesh[i * 8 + 1] = lo - 1;
    r->mesh[i * 8 + 5] = hi + 1;
  }
  r->mesh[0] = r->mesh[4] = start - 1;
  r->mesh[rows * 8] = r->mesh[rows * 8 + 4] = start + size + 1;

  /* the scale effect's corners go from the window's to the thumbnail's, on screen */
  float radius = r->radius;
  if (r->scale) radius = mix(r->radius, r->end_radius, e) * cw / MAX(1, mix(cw, icw, e));

  glUseProgram(r->genie);
  glUniform2f(r->u_view, r->width, r->height);
  glUniform1i(r->u_side, side);
  glUniform2f(r->u_along, start, size);
  glUniform2f(r->u_src, cw, aw);
  glUniform1f(r->u_radius, MIN(radius, MIN(cw, aw) / 2));
  glUniform1f(r->u_alpha, alpha);
  glBindTexture(GL_TEXTURE_2D, r->win_tex);
  glBindVertexArray(r->vao);
  glBindBuffer(GL_ARRAY_BUFFER, r->vbo);
  glBufferData(GL_ARRAY_BUFFER, (rows + 1) * 8 * sizeof(float), r->mesh, GL_STREAM_DRAW);
  glDrawArrays(GL_TRIANGLE_STRIP, 0, (rows + 1) * 2);
  glBindVertexArray(0);
  Box b = side ? (Box){start, lo, size, hi - lo} : (Box){lo, start, hi - lo, size};
  return grow(b, 2);
}

static Box draw_tile(Render *r, float alpha) {
  glUseProgram(r->quad);
  glUniform2f(r->q_view, r->width, r->height);
  glUniform4f(r->q_rect, r->tile.x, r->tile.y, r->tile.w, r->tile.h);
  glUniform1f(r->q_alpha, alpha);
  glBindTexture(GL_TEXTURE_2D, r->tile_tex);
  glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
  return grow(r->tile, 2);
}

static Box draw(Render *r, float t) {
  Box b = {0};
  glClearColor(0, 0, 0, 0);
  glClear(GL_COLOR_BUFFER_BIT);
  float u = handover(t);
  /* a thumbnail covers the picture as it fades in; an icon doesn't, so the picture fades out too */
  if (r->win_tex && u < 1) b = draw_window(r, t, r->alpha * (1 - u * u));
  if (r->tile_tex && u > 0) b = join(b, draw_tile(r, u));
  return b;
}

/* ---------- textures ---------- */

static void set_window_texture(Render *r, const void *bgra, int w, int h) {
  if (r->win_tex) glDeleteTextures(1, &r->win_tex);
  r->win_tex = new_texture();
  r->win_w = w;
  r->win_h = h;
  glPixelStorei(GL_UNPACK_ALIGNMENT, 4);
  glTexImage2D(GL_TEXTURE_2D, 0, GL_BGRA_EXT, w, h, 0, GL_BGRA_EXT, GL_UNSIGNED_BYTE, bgra);
  /* the pour squeezes one axis far more than the other */
  glGenerateMipmap(GL_TEXTURE_2D);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR);
  if (r->aniso) glTexParameterf(GL_TEXTURE_2D, GL_TEXTURE_MAX_ANISOTROPY_EXT, 8);
}

static void drop_textures(Render *r) {
  if (r->win_tex) glDeleteTextures(1, &r->win_tex);
  if (r->tile_tex) glDeleteTextures(1, &r->tile_tex);
  r->win_tex = r->tile_tex = 0;
}

/* ---------- presentation ---------- */

static void end_shown(Shown *s) {
  if (s->fb) wp_presentation_feedback_destroy(s->fb);
  s->fb = NULL;
}

static void report(Shown *s) {
  if (s->show) post(s->r, SHOWN, s->show, 0, 0);
  if (s->pour) post(s->r, POURED, s->pour, 0, 0);
  end_shown(s);
}

static void on_sync_output(void *data, struct wp_presentation_feedback *fb, struct wl_output *o) {}

static void on_presented(void *data, struct wp_presentation_feedback *fb, uint32_t hi, uint32_t lo,
                         uint32_t ns, uint32_t refresh, uint32_t seq_hi, uint32_t seq_lo, uint32_t flags) {
  Shown *s = data;
  Render *r = s->r;
  DockFxStage *g = r->stage;
  double at = (((uint64_t)hi << 32) | lo) * 1000.0 + ns / 1e6;
  if (refresh) r->refresh = refresh / 1e6;
  r->presented = at;
  g_mutex_lock(&g->lock);
  g->refresh = r->refresh;
  if (s->moving) {
    g->frames++;
    if (g->last_shown > 0) {
      double d = at - g->last_shown;
      g->intervals[g->n_intervals++ % MAX_INTERVALS] = d;
      if (d > 1.5 * r->refresh) g->late++;
    }
    g->last_shown = s->pour ? 0 : at;
  }
  g_mutex_unlock(&g->lock);
  report(s);
}

static void on_discarded(void *data, struct wp_presentation_feedback *fb) { report(data); }

static const struct wp_presentation_feedback_listener feedback_listener = {
    .sync_output = on_sync_output, .presented = on_presented, .discarded = on_discarded};

static void on_frame(void *data, struct wl_callback *cb, uint32_t time) {
  Render *r = data;
  wl_callback_destroy(cb);
  r->frame = NULL;
}

static const struct wl_callback_listener frame_listener = {.done = on_frame};

/* ---------- a frame ---------- */

/* progress is counted in vblanks, not in when the thread happened to wake up, so steps come out even.
 * The first frame is one step in, whatever came before it */
static void advance(Render *r) {
  double now = now_ms(), step = r->refresh;
  double next = r->predicted + step;
  if (!r->predicted) next = r->presented > 0 ? r->presented + ceil((now - r->presented) / step) * step : now + step;
  else if (next <= now) next += ceil((now - next) / step) * step; /* one was missed: stay on the clock */
  double by = r->predicted ? next - r->predicted : step;
  /* after a missed vblank the pour goes on from where it was: a double step shows more than the pause.
   * Only so often, or a slow GPU would stretch it */
  if (by > 1.5 * step && r->slips > 0) {
    r->slips--;
    by = step;
  }
  r->elapsed += by;
  r->predicted = next;
  float p = CLAMP(r->elapsed / r->ms, 0, 1);
  r->t = mix(r->from, r->to, p);
  if (r->hold >= 0) {
    r->t = r->hold;
    /* let go, it goes on from where it was held */
    r->elapsed = (r->hold - r->from) / (r->to - r->from) * r->ms;
  } else if (p >= 1) r->moving = FALSE;
}

static void render(Render *r) {
  gboolean moving = r->moving;
  if (moving) advance(r);
  gboolean ended = moving && !r->moving;
  /* held: one frame shows it, and hold() asks for the next */
  r->dirty = FALSE;

  glViewport(0, 0, r->width, r->height);
  Box b = draw(r, r->t);

  r->frame = wl_surface_frame(r->surface);
  wl_callback_add_listener(r->frame, &frame_listener, r);
  if (r->presentation) {
    Shown *s = NULL;
    for (int i = 0; i < MAX_SHOWN && !s; i++)
      if (!r->shown[i].fb) s = &r->shown[i];
    if (s) {
      *s = (Shown){r, wp_presentation_feedback(r->presentation, r->surface), r->show_serial,
                   ended ? r->pour_serial : 0, moving && r->hold < 0};
      wp_presentation_feedback_add_listener(s->fb, &feedback_listener, s);
      r->show_serial = 0;
    }
  }
  /* what changed is what the frame before covered and what this one does; GL counts from the bottom */
  Box d = join(r->last, b);
  int x = MAX(0, floorf(d.x)), y = MAX(0, floorf(d.y));
  int w = MIN(r->width, ceilf(d.x + d.w)) - x, h = MIN(r->height, ceilf(d.y + d.h)) - y;
  r->last = b;
  if (r->fresh || !r->swap_damage || w <= 0 || h <= 0) eglSwapBuffers(r->egl, r->draw);
  else {
    EGLint rect[4] = {x, r->height - y - h, w, h};
    r->swap_damage(r->egl, r->draw, rect, 1);
  }
  r->fresh = FALSE;
}

/* ---------- the overlay ---------- */

static void on_configure(void *data, struct zwlr_layer_surface_v1 *layer, uint32_t serial, uint32_t w, uint32_t h) {
  Render *r = data;
  zwlr_layer_surface_v1_ack_configure(layer, serial);
  wp_viewport_set_destination(r->viewport, w, h);
  r->configured = TRUE;
  r->dirty = TRUE;
}

/* Off the screen, but the surface keeps its buffers: allocating them, and the compositor importing them,
 * took the first frames of every pour past their vblank */
static void close_overlay(Render *r) {
  for (int i = 0; i < MAX_SHOWN; i++) end_shown(&r->shown[i]);
  if (r->frame) wl_callback_destroy(r->frame);
  r->frame = NULL;
  if (r->layer) {
    zwlr_layer_surface_v1_destroy(r->layer);
    wl_surface_attach(r->surface, NULL, 0, 0);
    wl_surface_commit(r->surface);
  }
  r->layer = NULL;
  r->configured = r->moving = r->dirty = FALSE;
  r->show_serial = r->pour_serial = 0;
  r->rehearsal = 0;
  g_mutex_lock(&r->stage->lock);
  r->stage->last_shown = 0;
  g_mutex_unlock(&r->stage->lock);
}

static void drop_surface(Render *r) {
  close_overlay(r);
  eglMakeCurrent(r->egl, r->idle, r->idle, r->ctx);
  if (r->draw != EGL_NO_SURFACE) eglDestroySurface(r->egl, r->draw);
  if (r->native) wl_egl_window_destroy(r->native);
  if (r->viewport) wp_viewport_destroy(r->viewport);
  if (r->surface) wl_surface_destroy(r->surface);
  r->draw = EGL_NO_SURFACE;
  r->native = NULL;
  r->viewport = NULL;
  r->surface = NULL;
}

static gboolean make_surface(Render *r, int width, int height) {
  if (r->surface && r->width == width && r->height == height) return TRUE;
  drop_surface(r);
  r->width = width;
  r->height = height;
  r->surface = wl_compositor_create_surface(r->compositor);
  r->viewport = wp_viewporter_get_viewport(r->viewporter, r->surface);
  struct wl_region *none = wl_compositor_create_region(r->compositor); /* clicks go through */
  wl_surface_set_input_region(r->surface, none);
  wl_region_destroy(none);
  r->native = wl_egl_window_create(r->surface, width, height);
  r->draw = eglCreateWindowSurface(r->egl, r->config, (EGLNativeWindowType)r->native, NULL);
  if (r->draw == EGL_NO_SURFACE || !eglMakeCurrent(r->egl, r->draw, r->draw, r->ctx)) {
    g_warning("dockfx: no EGL surface (0x%x)", eglGetError());
    drop_surface(r);
    return FALSE;
  }
  eglSwapInterval(r->egl, 0); /* frame callbacks pace it; a swap must never block */
  return TRUE;
}

static void on_closed(void *data, struct zwlr_layer_surface_v1 *layer) {
  Render *r = data;
  close_overlay(r);
  drop_textures(r);
  post(r, FAILED, 0, 0, 0);
}

static const struct zwlr_layer_surface_v1_listener layer_listener = {.configure = on_configure, .closed = on_closed};

static void open_overlay(Render *r, const char *name, int width, int height) {
  close_overlay(r);
  Output *o = NULL;
  for (int i = 0; i < MAX_OUTPUTS; i++)
    if (r->outputs[i].proxy && g_strcmp0(r->outputs[i].name, name) == 0) o = &r->outputs[i];
  if (!o) {
    g_warning("dockfx: no output %s", name);
    post(r, FAILED, 0, 0, 0);
    return;
  }
  if (!make_surface(r, width, height)) {
    post(r, FAILED, 0, 0, 0);
    return;
  }
  r->refresh = o->refresh > 0 ? o->refresh : 1000.0 / 60;
  r->presented = 0;
  r->t = 0;
  r->last = (Box){0};
  r->fresh = TRUE;
  r->layer = zwlr_layer_shell_v1_get_layer_surface(r->layer_shell, r->surface, o->proxy, ZWLR_LAYER_SHELL_V1_LAYER_OVERLAY, "dock-fx");
  zwlr_layer_surface_v1_add_listener(r->layer, &layer_listener, r);
  zwlr_layer_surface_v1_set_anchor(r->layer, 15);
  zwlr_layer_surface_v1_set_exclusive_zone(r->layer, -1);
  wl_surface_commit(r->surface);
}

/* ---------- waiting for the compositor ---------- */

/* one round of events; FALSE when the connection is gone. `ms` -1: until something happens */
static gboolean pump(Render *r, int ms, gboolean commands) {
  while (wl_display_prepare_read(r->dpy) != 0)
    if (wl_display_dispatch_pending(r->dpy) < 0) return FALSE;
  /* dispatching may have made a frame due */
  if (commands && r->configured && !r->frame && (r->dirty || (r->moving && r->hold < 0))) ms = 0;
  wl_display_flush(r->dpy);
  struct pollfd p[2] = {{wl_display_get_fd(r->dpy), POLLIN, 0}, {r->stage->wake, POLLIN, 0}};
  int n = poll(p, commands ? 2 : 1, ms);
  if (n > 0 && (p[0].revents & POLLIN)) {
    if (wl_display_read_events(r->dpy) < 0) return FALSE;
  } else {
    wl_display_cancel_read(r->dpy);
    if (n > 0 && (p[0].revents & (POLLERR | POLLHUP))) return FALSE;
  }
  if (commands && n > 0 && p[1].revents) {
    uint64_t v;
    if (read(r->stage->wake, &v, sizeof v) < 0 && errno != EAGAIN) return FALSE;
  }
  return wl_display_dispatch_pending(r->dpy) >= 0;
}

/* ---------- capture ---------- */

typedef struct {
  const char *want;
  struct ext_foreign_toplevel_handle_v1 *found, *current;
  GPtrArray *handles;
  int w, h;
  uint32_t format;
  gboolean constraints, ready, failed, retry;
} Shot;

static void h_closed(void *d, struct ext_foreign_toplevel_handle_v1 *h) {}
static void h_done(void *d, struct ext_foreign_toplevel_handle_v1 *h) {}
static void h_title(void *d, struct ext_foreign_toplevel_handle_v1 *h, const char *s) {}
static void h_identifier(void *d, struct ext_foreign_toplevel_handle_v1 *h, const char *id) {
  Shot *s = d;
  if (g_strcmp0(id, s->want) == 0) s->found = h;
}
static const struct ext_foreign_toplevel_handle_v1_listener handle_listener = {
    .closed = h_closed, .done = h_done, .title = h_title, .app_id = h_title, .identifier = h_identifier};

static void l_toplevel(void *d, struct ext_foreign_toplevel_list_v1 *l, struct ext_foreign_toplevel_handle_v1 *h) {
  g_ptr_array_add(((Shot *)d)->handles, h);
  ext_foreign_toplevel_handle_v1_add_listener(h, &handle_listener, d);
}
static void l_finished(void *d, struct ext_foreign_toplevel_list_v1 *l) {}
static const struct ext_foreign_toplevel_list_v1_listener list_listener = {.toplevel = l_toplevel, .finished = l_finished};

static void s_size(void *d, struct ext_image_copy_capture_session_v1 *x, uint32_t w, uint32_t h) {
  Shot *s = d;
  s->w = w;
  s->h = h;
}
static void s_format(void *d, struct ext_image_copy_capture_session_v1 *x, uint32_t f) {
  Shot *s = d;
  /* with alpha when there is a choice */
  if (f == WL_SHM_FORMAT_ARGB8888 || (f == WL_SHM_FORMAT_XRGB8888 && s->format != WL_SHM_FORMAT_ARGB8888)) s->format = f;
}
static void s_device(void *d, struct ext_image_copy_capture_session_v1 *x, struct wl_array *a) {}
static void s_dmabuf(void *d, struct ext_image_copy_capture_session_v1 *x, uint32_t f, struct wl_array *a) {}
static void s_done(void *d, struct ext_image_copy_capture_session_v1 *x) { ((Shot *)d)->constraints = TRUE; }
static void s_stopped(void *d, struct ext_image_copy_capture_session_v1 *x) { ((Shot *)d)->failed = TRUE; }
static const struct ext_image_copy_capture_session_v1_listener session_listener = {
    .buffer_size = s_size, .shm_format = s_format, .dmabuf_device = s_device, .dmabuf_format = s_dmabuf,
    .done = s_done, .stopped = s_stopped};

static void f_transform(void *d, struct ext_image_copy_capture_frame_v1 *f, uint32_t t) {}
static void f_damage(void *d, struct ext_image_copy_capture_frame_v1 *f, int32_t x, int32_t y, int32_t w, int32_t h) {}
static void f_time(void *d, struct ext_image_copy_capture_frame_v1 *f, uint32_t a, uint32_t b, uint32_t c) {}
static void f_ready(void *d, struct ext_image_copy_capture_frame_v1 *f) { ((Shot *)d)->ready = TRUE; }
static void f_failed(void *d, struct ext_image_copy_capture_frame_v1 *f, uint32_t reason) {
  Shot *s = d;
  s->failed = TRUE;
  s->retry = reason == EXT_IMAGE_COPY_CAPTURE_FRAME_V1_FAILURE_REASON_BUFFER_CONSTRAINTS;
}
static const struct ext_image_copy_capture_frame_v1_listener copy_listener = {
    .transform = f_transform, .damage = f_damage, .presentation_time = f_time, .ready = f_ready, .failed = f_failed};

static gboolean wait_for(Render *r, const gboolean *flag, const gboolean *failed, double until) {
  while (!*flag && !*failed) {
    double left = until - now_ms();
    if (left <= 0 || !pump(r, (int)ceil(left), FALSE)) return FALSE;
  }
  return !*failed;
}

typedef struct {
  void *data;
  size_t size;
} Mapping;

static void unmap(gpointer p) {
  Mapping *m = p;
  munmap(m->data, m->size);
  g_free(m);
}

/* the window's pixels, wherever it is (the hidden workspace too), or NULL */
static GBytes *shoot(Render *r, struct wl_registry *registry, Shot *s) {
  double until = now_ms() + CAPTURE_LIMIT;
  GBytes *bytes = NULL;
  struct ext_foreign_toplevel_list_v1 *list = wl_registry_bind(registry, r->toplevels, &ext_foreign_toplevel_list_v1_interface, 1);
  s->handles = g_ptr_array_new();
  ext_foreign_toplevel_list_v1_add_listener(list, &list_listener, s);
  /* the bind, then what it announced */
  wl_display_roundtrip(r->dpy);
  if (!s->found) wl_display_roundtrip(r->dpy);
  if (s->found) {
    struct ext_image_capture_source_v1 *source = ext_foreign_toplevel_image_capture_source_manager_v1_create_source(r->sources, s->found);
    struct ext_image_copy_capture_session_v1 *session = ext_image_copy_capture_manager_v1_create_session(r->copy, source, 0);
    ext_image_copy_capture_session_v1_add_listener(session, &session_listener, s);
    for (int attempt = 0; attempt < 2 && !bytes; attempt++) {
      s->ready = s->failed = s->retry = FALSE;
      if (!wait_for(r, &s->constraints, &s->failed, until) || s->format == NO_FORMAT || s->w <= 0 || s->h <= 0) break;
      size_t size = (size_t)s->w * s->h * 4;
      int w = s->w, h = s->h;
      int fd = memfd_create("dockfx", MFD_CLOEXEC);
      void *data = fd >= 0 && ftruncate(fd, size) == 0 ? mmap(NULL, size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0) : MAP_FAILED;
      if (data == MAP_FAILED) {
        if (fd >= 0) close(fd);
        break;
      }
      Mapping *m = g_new(Mapping, 1);
      *m = (Mapping){data, size};
      GBytes *b = g_bytes_new_with_free_func(data, size, unmap, m);
      struct wl_shm_pool *pool = wl_shm_create_pool(r->shm, fd, size);
      struct wl_buffer *buffer = wl_shm_pool_create_buffer(pool, 0, w, h, w * 4, s->format);
      wl_shm_pool_destroy(pool);
      close(fd);
      struct ext_image_copy_capture_frame_v1 *frame = ext_image_copy_capture_session_v1_create_frame(session);
      ext_image_copy_capture_frame_v1_add_listener(frame, &copy_listener, s);
      ext_image_copy_capture_frame_v1_attach_buffer(frame, buffer);
      ext_image_copy_capture_frame_v1_damage_buffer(frame, 0, 0, w, h);
      ext_image_copy_capture_frame_v1_capture(frame);
      if (wait_for(r, &s->ready, &s->failed, until)) bytes = b;
      else g_bytes_unref(b);
      s->w = w;
      s->h = h;
      ext_image_copy_capture_frame_v1_destroy(frame);
      wl_buffer_destroy(buffer);
      if (!bytes && !s->retry) break;
      /* it was resized meanwhile: the new size may still be on its way */
      if (!bytes) wl_display_roundtrip(r->dpy);
    }
    ext_image_copy_capture_session_v1_destroy(session);
    ext_image_capture_source_v1_destroy(source);
  }
  ext_foreign_toplevel_list_v1_stop(list);
  wl_display_roundtrip(r->dpy);
  for (guint i = 0; i < s->handles->len; i++) ext_foreign_toplevel_handle_v1_destroy(s->handles->pdata[i]);
  ext_foreign_toplevel_list_v1_destroy(list);
  g_ptr_array_unref(s->handles);
  return bytes;
}

static GBytes *shoot_opaque(Render *r, struct wl_registry *registry, const char *id, int *w, int *h) {
  Shot s = {.want = id, .format = NO_FORMAT};
  GBytes *b = r->copy && r->sources && r->toplevels ? shoot(r, registry, &s) : NULL;
  if (b && s.format == WL_SHM_FORMAT_XRGB8888) {
    guint32 *px = (guint32 *)g_bytes_get_data(b, NULL);
    for (int i = 0; i < s.w * s.h; i++) px[i] |= 0xff000000u;
  }
  *w = s.w;
  *h = s.h;
  return b;
}

/* is `b` the window at the size it was given, drawn by its app since the last capture? */
static gboolean redrawn(DockFxStage *g, GBytes *b, int w, int h, const int want[2]) {
  if (abs(w - want[0]) > 1 || abs(h - want[1]) > 1) return FALSE;
  /* only this thread changes the last capture */
  return !g->pixels || !same_picture(g_bytes_get_data(g->pixels, NULL), g->pixels_w, g->pixels_h, g_bytes_get_data(b, NULL), w, h);
}

static gboolean asked_for_more(DockFxStage *g) {
  g_mutex_lock(&g->lock);
  gboolean more = !g_queue_is_empty(&g->cmds);
  g_mutex_unlock(&g->lock);
  return more;
}

/* `want`: the size the window was just given, or 0 to take it as it is */
static void capture(Render *r, struct wl_registry *registry, guint serial, const char *id, const int want[2]) {
  DockFxStage *g = r->stage;
  double t0 = now_ms();
  int w, h;
  GBytes *b = shoot_opaque(r, registry, id, &w, &h);
  while (b && want[0] > 0 && !redrawn(g, b, w, h, want) && now_ms() - t0 < REDRAW_LIMIT && !asked_for_more(g)) {
    g_usleep(REDRAW_POLL * 1000);
    g_bytes_unref(b);
    b = shoot_opaque(r, registry, id, &w, &h);
  }
  if (!b) {
    post(r, CAPTURED, serial, 0, 0);
    return;
  }
  double t1 = now_ms();
  set_window_texture(r, g_bytes_get_data(b, NULL), w, h);
  glFinish(); /* paid here, not in the first frame */
  g_mutex_lock(&g->lock);
  g_clear_pointer(&g->pixels, g_bytes_unref);
  g->pixels = b;
  g->pixels_w = w;
  g->pixels_h = h;
  g->capture_ms = t1 - t0;
  g->upload_ms = now_ms() - t1;
  g_mutex_unlock(&g->lock);
  post(r, CAPTURED, serial, w, h);
}

/* ---------- start ---------- */

static void o_geometry(void *d, struct wl_output *o, int32_t x, int32_t y, int32_t pw, int32_t ph, int32_t sp, const char *mk, const char *md, int32_t t) {}
static void o_mode(void *d, struct wl_output *o, uint32_t flags, int32_t w, int32_t h, int32_t mhz) {
  if ((flags & WL_OUTPUT_MODE_CURRENT) && mhz > 0) ((Output *)d)->refresh = 1e6 / mhz;
}
static void o_done(void *d, struct wl_output *o) {}
static void o_scale(void *d, struct wl_output *o, int32_t s) {}
static void o_name(void *d, struct wl_output *o, const char *name) {
  g_free(((Output *)d)->name);
  ((Output *)d)->name = g_strdup(name);
}
static void o_description(void *d, struct wl_output *o, const char *s) {}
static const struct wl_output_listener output_listener = {
    .geometry = o_geometry, .mode = o_mode, .done = o_done, .scale = o_scale, .name = o_name, .description = o_description};

static void on_global(void *data, struct wl_registry *reg, uint32_t name, const char *iface, uint32_t version) {
  Render *r = data;
#define BIND(field, type, v) \
  else if (strcmp(iface, type##_interface.name) == 0) r->field = wl_registry_bind(reg, name, &type##_interface, MIN(version, v))
  if (strcmp(iface, wl_output_interface.name) == 0) {
    for (int i = 0; i < MAX_OUTPUTS; i++) {
      Output *o = &r->outputs[i];
      if (o->proxy || version < 4) continue;
      o->global = name;
      o->proxy = wl_registry_bind(reg, name, &wl_output_interface, 4);
      wl_output_add_listener(o->proxy, &output_listener, o);
      break;
    }
  }
  BIND(compositor, wl_compositor, 4);
  BIND(shm, wl_shm, 1);
  BIND(layer_shell, zwlr_layer_shell_v1, 4);
  BIND(viewporter, wp_viewporter, 1);
  BIND(presentation, wp_presentation, 1);
  BIND(copy, ext_image_copy_capture_manager_v1, 1);
  BIND(sources, ext_foreign_toplevel_image_capture_source_manager_v1, 1);
  else if (strcmp(iface, ext_foreign_toplevel_list_v1_interface.name) == 0) r->toplevels = name;
#undef BIND
}

static void on_global_remove(void *data, struct wl_registry *reg, uint32_t name) {
  Render *r = data;
  for (int i = 0; i < MAX_OUTPUTS; i++) {
    Output *o = &r->outputs[i];
    if (!o->proxy || o->global != name) continue;
    wl_output_release(o->proxy);
    g_free(o->name);
    *o = (Output){0};
  }
}

static const struct wl_registry_listener registry_listener = {.global = on_global, .global_remove = on_global_remove};

static gboolean start_gl(Render *r) {
  r->egl = eglGetPlatformDisplay(EGL_PLATFORM_WAYLAND_KHR, r->dpy, NULL);
  if (r->egl == EGL_NO_DISPLAY || !eglInitialize(r->egl, NULL, NULL) || !eglBindAPI(EGL_OPENGL_ES_API)) return FALSE;
  const EGLint want[] = {EGL_SURFACE_TYPE, EGL_WINDOW_BIT | EGL_PBUFFER_BIT, EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT,
                         EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_ALPHA_SIZE, 8, EGL_NONE};
  EGLConfig configs[64];
  EGLint n = 0;
  if (!eglChooseConfig(r->egl, want, configs, 64, &n) || !n) return FALSE;
  /* deeper formats sort first */
  for (int i = 0; i < n && !r->config; i++) {
    EGLint red = 0;
    eglGetConfigAttrib(r->egl, configs[i], EGL_RED_SIZE, &red);
    if (red == 8) r->config = configs[i];
  }
  if (!r->config) return FALSE;
  const EGLint three[] = {EGL_CONTEXT_MAJOR_VERSION, 3, EGL_NONE};
  const EGLint one[] = {EGL_WIDTH, 64, EGL_HEIGHT, 64, EGL_NONE};
  r->ctx = eglCreateContext(r->egl, r->config, EGL_NO_CONTEXT, three);
  r->idle = eglCreatePbufferSurface(r->egl, r->config, one);
  if (r->ctx == EGL_NO_CONTEXT || !eglMakeCurrent(r->egl, r->idle, r->idle, r->ctx)) return FALSE;
  const char *ext = eglQueryString(r->egl, EGL_EXTENSIONS);
  if (strstr(ext, "EGL_KHR_swap_buffers_with_damage"))
    r->swap_damage = (PFNEGLSWAPBUFFERSWITHDAMAGEKHRPROC)eglGetProcAddress("eglSwapBuffersWithDamageKHR");
  const char *gl = (const char *)glGetString(GL_EXTENSIONS);
  if (!strstr(gl, "GL_EXT_texture_format_BGRA8888")) return FALSE;
  r->aniso = strstr(gl, "GL_EXT_texture_filter_anisotropic") != NULL;

  r->genie = program(GENIE_VERT, GENIE_FRAG);
  r->quad = program(QUAD_VERT, QUAD_FRAG);
  if (!r->genie || !r->quad) return FALSE;
#define U(p, n) glGetUniformLocation(r->p, n)
  r->u_view = U(genie, "u_view");
  r->u_side = U(genie, "u_side");
  r->u_along = U(genie, "u_along");
  r->u_src = U(genie, "u_src");
  r->u_radius = U(genie, "u_radius");
  r->u_alpha = U(genie, "u_alpha");
  r->q_view = U(quad, "u_view");
  r->q_rect = U(quad, "u_rect");
  r->q_alpha = U(quad, "u_alpha");
#undef U
  r->mesh = g_new(float, (MAX_ROWS + 1) * 8);
  glGenVertexArrays(1, &r->vao);
  glGenBuffers(1, &r->vbo);
  glBindVertexArray(r->vao);
  glBindBuffer(GL_ARRAY_BUFFER, r->vbo);
  glEnableVertexAttribArray(0);
  glVertexAttribPointer(0, 4, GL_FLOAT, GL_FALSE, 0, NULL);
  glBindVertexArray(0);
  glEnable(GL_BLEND);
  glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);

  /* drivers finish compiling on first use, with the state of that draw: use everything once, now */
  static const guint8 blank[64 * 64 * 4];
  r->width = r->height = 64;
  r->win = (Box){0, 0, 64, 40};
  r->target = r->tile = (Box){40, 56, 8, 8};
  r->radius = 8;
  r->alpha = 1;
  set_window_texture(r, blank, 64, 64);
  r->tile_tex = new_texture();
  glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, 8, 8, 0, GL_RGBA, GL_UNSIGNED_BYTE, blank);
  glViewport(0, 0, 64, 64);
  for (int side = 0; side < 3; side++) {
    r->side = side;
    draw(r, 0);
    draw(r, 0.9f);
  }
  glFinish();
  drop_textures(r);
  return glGetError() == GL_NO_ERROR;
}

/* ---------- the thread ---------- */

static Box box_of(const float *d) { return (Box){d[0], d[1], d[2], d[3]}; }

static void obey(Render *r, struct wl_registry *registry, Cmd *c) {
  switch (c->type) {
  case CMD_CAPTURE:
    capture(r, registry, c->serial, c->s, c->i);
    break;
  case CMD_OPEN:
    open_overlay(r, c->s, c->i[0], c->i[1]);
    break;
  case CMD_REHEARSE:
    if (r->layer) break;
    open_overlay(r, c->s, c->i[0], c->i[1]);
    r->rehearsal = REHEARSAL;
    break;
  case CMD_CLOSE:
    close_overlay(r);
    drop_textures(r);
    g_mutex_lock(&r->stage->lock);
    g_clear_pointer(&r->stage->pixels, g_bytes_unref);
    g_mutex_unlock(&r->stage->lock);
    break;
  case CMD_WINDOW:
    r->win = box_of(c->d);
    r->radius = c->d[4];
    r->alpha = c->d[5];
    r->scale = c->i[0];
    r->side = c->i[1];
    break;
  case CMD_TARGET:
    r->target = box_of(c->d);
    r->end_radius = c->d[4];
    break;
  case CMD_TILE:
    if (c->bytes) {
      if (r->tile_tex) glDeleteTextures(1, &r->tile_tex);
      r->tile_tex = new_texture();
      glPixelStorei(GL_UNPACK_ALIGNMENT, 4);
      glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, c->i[0], c->i[1], 0, GL_RGBA, GL_UNSIGNED_BYTE, g_bytes_get_data(c->bytes, NULL));
    }
    r->tile = box_of(c->d);
    r->dirty = TRUE;
    break;
  case CMD_SHOW:
    r->t = c->d[0];
    r->moving = FALSE;
    r->show_serial = c->serial;
    r->dirty = TRUE;
    break;
  case CMD_POUR:
    r->from = c->d[0];
    r->to = c->d[1];
    r->ms = MAX(1, c->d[2]);
    r->elapsed = 0;
    r->slips = SLIPS;
    r->predicted = 0;
    r->pour_serial = c->serial;
    r->moving = TRUE;
    r->dirty = TRUE;
    g_mutex_lock(&r->stage->lock);
    r->stage->pours++;
    r->stage->last_shown = 0;
    g_mutex_unlock(&r->stage->lock);
    break;
  case CMD_HOLD:
    r->hold = c->d[0];
    r->predicted = 0;
    r->dirty = TRUE;
    break;
  case CMD_QUIT:
    break;
  }
}

static void free_cmd(Cmd *c) {
  g_free(c->s);
  g_clear_pointer(&c->bytes, g_bytes_unref);
  g_free(c);
}

static gpointer run(gpointer data) {
  DockFxStage *g = data; /* it joins this thread before it goes */
  Render *r = g_new0(Render, 1);
  r->stage = g;
  r->hold = -1;
  double t0 = now_ms();
  struct wl_registry *registry = NULL;
  r->dpy = wl_display_connect(NULL);
  gboolean ok = r->dpy != NULL;
  if (ok) {
    registry = wl_display_get_registry(r->dpy);
    wl_registry_add_listener(registry, &registry_listener, r);
    wl_display_roundtrip(r->dpy); /* the globals */
    wl_display_roundtrip(r->dpy); /* the outputs' names */
    ok = r->compositor && r->shm && r->layer_shell && r->viewporter && r->presentation && start_gl(r);
  }
  if (!ok) {
    g_warning("dockfx: no effects: the compositor or GL lacks something they need");
    post(r, FAILED, 0, TRUE, 0);
  }
  g_mutex_lock(&g->lock);
  g->warm_ms = now_ms() - t0;
  g_mutex_unlock(&g->lock);

  gboolean quit = FALSE;
  while (ok && !quit) {
    Cmd *c;
    do {
      g_mutex_lock(&g->lock);
      c = g_queue_pop_head(&g->cmds);
      g_mutex_unlock(&g->lock);
      if (c) {
        quit |= c->type == CMD_QUIT;
        obey(r, registry, c);
        free_cmd(c);
      }
    } while (c && !quit);
    if (quit) break;
    if (r->rehearsal && r->configured && !r->frame && --r->rehearsal == 0) close_overlay(r);
    if (r->configured && !r->frame && (r->dirty || (r->moving && r->hold < 0))) {
      render(r);
      r->dirty = r->rehearsal > 0;
    }
    if (!pump(r, -1, TRUE)) {
      g_warning("dockfx: lost the compositor");
      post(r, FAILED, 0, TRUE, 0);
      break;
    }
  }
  if (r->ctx) {
    drop_surface(r);
    eglMakeCurrent(r->egl, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
    eglDestroyContext(r->egl, r->ctx);
    eglTerminate(r->egl);
  }
  if (r->dpy) wl_display_disconnect(r->dpy);
  for (int i = 0; i < MAX_OUTPUTS; i++) g_free(r->outputs[i].name);
  g_free(r->mesh);
  g_free(r);
  return NULL;
}

/* ---------- the object ---------- */

static Cmd *cmd(CmdType type, guint serial) {
  Cmd *c = g_new0(Cmd, 1);
  c->type = type;
  c->serial = serial;
  return c;
}

static void put(DockFxStage *self, Cmd *c) {
  g_mutex_lock(&self->lock);
  g_queue_push_tail(&self->cmds, c);
  g_mutex_unlock(&self->lock);
  uint64_t one = 1;
  if (write(self->wake, &one, sizeof one) < 0) g_warning("dockfx: %s", g_strerror(errno));
}

/**
 * dock_fx_stage_new:
 *
 * Starts the thread, which gets everything ready. The arguments are the pour's cubic-bezier curve.
 */
DockFxStage *dock_fx_stage_new(double x1, double y1, double x2, double y2) {
  DockFxStage *self = g_object_new(DOCK_FX_TYPE_STAGE, NULL);
  self->curve[0] = x1;
  self->curve[1] = y1;
  self->curve[2] = x2;
  self->curve[3] = y2;
  self->thread = g_thread_new("dock-fx", run, self);
  return self;
}

/**
 * dock_fx_stage_capture:
 * @toplevel: the window's ext-foreign-toplevel identifier (Hyprland's stableId)
 *
 * Make the window's picture the one the effects draw. ::captured follows, with size 0 when it failed.
 */
void dock_fx_stage_capture(DockFxStage *self, guint serial, const char *toplevel) {
  Cmd *c = cmd(CMD_CAPTURE, serial);
  c->s = g_strdup(toplevel);
  put(self, c);
}

/**
 * dock_fx_stage_recapture:
 * @toplevel: as for dock_fx_stage_capture()
 * @width: the size the window was given since the last capture
 * @height: ditto
 *
 * Capture the window again, once its app has drawn it at the new size. An app that takes too long is
 * captured as it is. Answered as dock_fx_stage_capture() is.
 */
void dock_fx_stage_recapture(DockFxStage *self, guint serial, const char *toplevel, int width, int height) {
  Cmd *c = cmd(CMD_CAPTURE, serial);
  c->s = g_strdup(toplevel);
  c->i[0] = width;
  c->i[1] = height;
  put(self, c);
}

/**
 * dock_fx_stage_rehearse:
 *
 * Map the overlay for a few empty frames, so that its buffers exist before the first effect on a monitor
 * of this size. Arguments as for dock_fx_stage_open().
 */
void dock_fx_stage_rehearse(DockFxStage *self, const char *output, int width, int height) {
  Cmd *c = cmd(CMD_REHEARSE, 0);
  c->s = g_strdup(output);
  c->i[0] = width;
  c->i[1] = height;
  put(self, c);
}

/**
 * dock_fx_stage_open:
 * @output: connector name
 * @width: its mode, device px
 * @height: ditto
 *
 * Put the overlay on a monitor. Nothing shows before dock_fx_stage_show().
 */
void dock_fx_stage_open(DockFxStage *self, const char *output, int width, int height) {
  Cmd *c = cmd(CMD_OPEN, 0);
  c->s = g_strdup(output);
  c->i[0] = width;
  c->i[1] = height;
  put(self, c);
}

/**
 * dock_fx_stage_close:
 *
 * Take the overlay down and let go of the pictures.
 */
void dock_fx_stage_close(DockFxStage *self) { put(self, cmd(CMD_CLOSE, 0)); }

static Cmd *boxed(CmdType type, double x, double y, double w, double h) {
  Cmd *c = cmd(type, 0);
  c->d[0] = x;
  c->d[1] = y;
  c->d[2] = w;
  c->d[3] = h;
  return c;
}

/**
 * dock_fx_stage_set_window:
 * @scale: the scale effect instead of the genie
 * @side: where the dock is: 0 bottom, 1 left, 2 right
 *
 * Where the window is, and how the compositor draws it there.
 */
void dock_fx_stage_set_window(DockFxStage *self, double x, double y, double w, double h, double radius, double alpha, gboolean scale, int side) {
  Cmd *c = boxed(CMD_WINDOW, x, y, w, h);
  c->d[4] = radius;
  c->d[5] = alpha;
  c->i[0] = scale;
  c->i[1] = side;
  put(self, c);
}

/**
 * dock_fx_stage_set_target:
 *
 * Where the window's picture ends up in the dock, and its corner radius there.
 */
void dock_fx_stage_set_target(DockFxStage *self, double x, double y, double w, double h, double radius) {
  Cmd *c = boxed(CMD_TARGET, x, y, w, h);
  c->d[4] = radius;
  put(self, c);
}

/**
 * dock_fx_stage_set_tile:
 * @rgba: (nullable): premultiplied RGBA rows without padding; %NULL keeps the picture and moves it
 *
 * What the dock draws at the end of the pour. It may come, and come again, while one runs.
 */
void dock_fx_stage_set_tile(DockFxStage *self, GBytes *rgba, int width, int height, double x, double y, double w, double h) {
  if (rgba && g_bytes_get_size(rgba) < (gsize)width * height * 4) return;
  Cmd *c = boxed(CMD_TILE, x, y, w, h);
  c->bytes = rgba ? g_bytes_ref(rgba) : NULL;
  c->i[0] = width;
  c->i[1] = height;
  put(self, c);
}

/**
 * dock_fx_stage_show:
 *
 * Draw the effect at @t (0 the window, 1 the dock). ::shown follows once that is on the screen.
 */
void dock_fx_stage_show(DockFxStage *self, guint serial, double t) {
  Cmd *c = cmd(CMD_SHOW, serial);
  c->d[0] = t;
  put(self, c);
}

/**
 * dock_fx_stage_pour:
 *
 * Run the effect. ::poured follows once its last frame is on the screen.
 */
void dock_fx_stage_pour(DockFxStage *self, guint serial, double from, double to, double ms) {
  Cmd *c = cmd(CMD_POUR, serial);
  c->d[0] = from;
  c->d[1] = to;
  c->d[2] = ms;
  put(self, c);
}

/**
 * dock_fx_stage_hold:
 *
 * Hold every pour at @t, for stills; negative lets it finish.
 */
void dock_fx_stage_hold(DockFxStage *self, double t) {
  Cmd *c = cmd(CMD_HOLD, 0);
  c->d[0] = t;
  put(self, c);
}

/* ---------- the thumbnail ---------- */

typedef struct {
  GBytes *pixels;
  int w, h, max;
  char *path;
} Save;

static void free_save(gpointer data) {
  Save *s = data;
  g_bytes_unref(s->pixels);
  g_free(s->path);
  g_free(s);
}

static void save_thread(GTask *task, gpointer source, gpointer data, GCancellable *cancellable) {
  Save *s = data;
  const guint8 *in = g_bytes_get_data(s->pixels, NULL);
  GdkPixbuf *full = gdk_pixbuf_new(GDK_COLORSPACE_RGB, FALSE, 8, s->w, s->h);
  if (!full) {
    g_task_return_new_error(task, G_IO_ERROR, G_IO_ERROR_FAILED, "no memory");
    return;
  }
  guint8 *out = gdk_pixbuf_get_pixels(full);
  int stride = gdk_pixbuf_get_rowstride(full);
  for (int y = 0; y < s->h; y++) {
    const guint8 *a = in + (gsize)y * s->w * 4;
    guint8 *b = out + (gsize)y * stride;
    for (int x = 0; x < s->w; x++, a += 4, b += 3) b[0] = a[2], b[1] = a[1], b[2] = a[0];
  }
  double k = MIN(1.0, (double)s->max / MAX(s->w, s->h));
  GdkPixbuf *small = gdk_pixbuf_scale_simple(full, MAX(1, (int)round(s->w * k)), MAX(1, (int)round(s->h * k)), GDK_INTERP_BILINEAR);
  GError *error = NULL;
  gboolean ok = small && gdk_pixbuf_save(small, s->path, "png", &error, "compression", "1", NULL);
  g_clear_object(&small);
  g_object_unref(full);
  if (ok) g_task_return_boolean(task, TRUE);
  else g_task_return_error(task, error ? error : g_error_new_literal(G_IO_ERROR, G_IO_ERROR_FAILED, "no memory"));
}

/**
 * dock_fx_stage_save_async:
 * @max: the longer side, at most
 *
 * Write the last capture to @path as a PNG, without its alpha, on a worker thread.
 */
void dock_fx_stage_save_async(DockFxStage *self, const char *path, int max, GCancellable *cancellable, GAsyncReadyCallback callback, gpointer user_data) {
  GTask *task = g_task_new(self, cancellable, callback, user_data);
  g_mutex_lock(&self->lock);
  Save *s = NULL;
  if (self->pixels) {
    s = g_new(Save, 1);
    *s = (Save){g_bytes_ref(self->pixels), self->pixels_w, self->pixels_h, max, g_strdup(path)};
  }
  g_mutex_unlock(&self->lock);
  if (s) {
    g_task_set_task_data(task, s, free_save);
    g_task_run_in_thread(task, save_thread);
  } else g_task_return_new_error(task, G_IO_ERROR, G_IO_ERROR_NOT_FOUND, "nothing captured");
  g_object_unref(task);
}

/**
 * dock_fx_stage_save_finish:
 */
gboolean dock_fx_stage_save_finish(DockFxStage *self, GAsyncResult *result, GError **error) {
  return g_task_propagate_boolean(G_TASK(result), error);
}

static int by_value(const void *a, const void *b) {
  double d = *(const double *)a - *(const double *)b;
  return d < 0 ? -1 : d > 0;
}

/**
 * dock_fx_stage_dup_stats:
 *
 * What reached the screen, as JSON: times between presented frames of a pour, and how many were late.
 * Returns: (transfer full):
 */
char *dock_fx_stage_dup_stats(DockFxStage *self) {
  double v[MAX_INTERVALS];
  g_mutex_lock(&self->lock);
  guint n = MIN(self->n_intervals, MAX_INTERVALS);
  memcpy(v, self->intervals, n * sizeof *v);
  qsort(v, n, sizeof *v, by_value);
#define PCT(p) (n ? v[MIN(n - 1, (guint)((p) * n))] : 0)
  char *s = g_strdup_printf("{\"pours\":%u,\"frames\":%u,\"late\":%u,\"intervalMs\":{\"p50\":%.2f,\"p99\":%.2f,\"max\":%.2f},"
                            "\"period\":%.2f,\"warmMs\":%.1f,\"captureMs\":%.1f,\"uploadMs\":%.1f}",
                            self->pours, self->frames, self->late, PCT(0.5), PCT(0.99), n ? v[n - 1] : 0,
                            self->refresh, self->warm_ms, self->capture_ms, self->upload_ms);
#undef PCT
  g_mutex_unlock(&self->lock);
  return s;
}

static void dock_fx_stage_finalize(GObject *object) {
  DockFxStage *self = DOCK_FX_STAGE(object);
  if (self->thread) {
    put(self, cmd(CMD_QUIT, 0));
    g_thread_join(self->thread);
  }
  g_queue_clear_full(&self->cmds, (GDestroyNotify)free_cmd);
  g_clear_pointer(&self->pixels, g_bytes_unref);
  g_mutex_clear(&self->lock);
  close(self->wake);
  G_OBJECT_CLASS(dock_fx_stage_parent_class)->finalize(object);
}

static void dock_fx_stage_class_init(DockFxStageClass *klass) {
  G_OBJECT_CLASS(klass)->finalize = dock_fx_stage_finalize;
  GType type = G_TYPE_FROM_CLASS(klass);
  signals[CAPTURED] = g_signal_new("captured", type, G_SIGNAL_RUN_LAST, 0, NULL, NULL, NULL, G_TYPE_NONE, 3, G_TYPE_UINT, G_TYPE_INT, G_TYPE_INT);
  signals[SHOWN] = g_signal_new("shown", type, G_SIGNAL_RUN_LAST, 0, NULL, NULL, NULL, G_TYPE_NONE, 1, G_TYPE_UINT);
  signals[POURED] = g_signal_new("poured", type, G_SIGNAL_RUN_LAST, 0, NULL, NULL, NULL, G_TYPE_NONE, 1, G_TYPE_UINT);
  /* the overlay cannot be shown; TRUE: nor ever again (no compositor, no GL) */
  signals[FAILED] = g_signal_new("failed", type, G_SIGNAL_RUN_LAST, 0, NULL, NULL, NULL, G_TYPE_NONE, 1, G_TYPE_BOOLEAN);
}

static void dock_fx_stage_init(DockFxStage *self) {
  g_mutex_init(&self->lock);
  g_queue_init(&self->cmds);
  self->wake = eventfd(0, EFD_CLOEXEC | EFD_NONBLOCK);
}
