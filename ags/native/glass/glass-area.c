/* GlassArea: Liquid Glass at true physical pixels, refracting the wallpaper.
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
 * The backdrop is the wallpaper exactly as awww shows it on this output (a
 * `GLW1` file from glass-wallprep: physical px, already cropped/resized), so a
 * pixel with zero displacement is a texelFetch of the very pixel on screen.
 *
 * Power: nothing here runs on a timer. A frame is rendered only when a setter
 * changed a value (or size/scale changed); otherwise snapshot() re-appends the
 * last texture. JS drives animations from a tick callback that exists only
 * while something moves.
 *
 * All geometry passed in (shapes, origin, tunables in px) is LOGICAL px; the
 * shader multiplies by the surface scale.
 */
#include "glass-area.h"

#include <epoxy/gl.h>
#include <math.h>
#include <string.h>

typedef struct {
  GLuint id;
  int width;
  int height;
  gboolean in_use;
} GlassTex;

#define POOL_SIZE 3
#define MAX_SHAPES 8

/* Tunables, in the order of the u_p[] uniform (4 x vec4). Keep in sync with
 * the #defines in FRAG_SRC and with GLASS (widget/bar/glass/config.ts). */
static const char *PARAM_NAMES[] = {
    "bezel",        /* 0  bezel width, logical px */
    "thickness",    /* 1  glass thickness, logical px (0 = no refraction) */
    "ior",          /* 2  index of refraction */
    "specular",     /* 3  rim highlight intensity 0..1 */
    "light-angle",  /* 4  degrees, 0 = from the right, 90 = from the top */
    "rim-width",    /* 5  specular rim width, logical px */
    "merge",        /* 6  smooth-min k, logical px (0 = hard union) */
    "shadow",       /* 7  outer shadow opacity 0..1 */
    "shadow-radius",/* 8  logical px */
    "shadow-y",     /* 9  logical px, downwards */
    "edge-shade",   /* 10 inner edge darkening 0..1 */
    "chroma",       /* 11 chromatic aberration: R/B displacement spread, 0..~0.1 */
    "squircle",     /* 12 corner exponent: 2 = circular, 4 = squircle */
    "squish",       /* 13 max press stretch, fraction of size */
    "secondary",    /* 14 opposite-edge highlight, fraction of specular */
    "pattern",      /* 15 debug: 1 = physical-pixel test pattern (smoke test) */
    "profile",      /* 16 bezel height profile: 0 = squircle (1-(1-t)^4)^(1/4), n > 0 = 1-(1-t)^n */
    "frost",        /* 17 light backdrop blur radius, logical px (0 = sharp) */
    "glow",         /* 18 press light: brightness added at the press point 0..1 */
    "glow-radius",  /* 19 press light: spread at full press, logical px */
};
#define N_PARAMS G_N_ELEMENTS(PARAM_NAMES)
G_STATIC_ASSERT(N_PARAMS == 20);

struct _GlassArea {
  GtkWidget parent_instance;

  GdkGLContext *context;
  GError *error;
  GLuint program;
  GLuint vao;
  GLuint fbo;
  struct {
    GLint fb_size, scale, origin, wall, wall_size, n, rect, sa, sb, sc, p, tint;
  } u;

  GlassTex pool[POOL_SIZE];
  GdkTexture *texture; /* last rendered frame */
  gboolean dirty;

  GdkSurface *surface; /* watched for notify::scale */
  gulong scale_handler;

  int fb_width;
  int fb_height;
  double surface_scale;

  /* backdrop */
  GMappedFile *wall_map; /* GLW1 file; kept mapped for measure_luminance */
  int wall_w, wall_h;
  GLuint wall_tex;
  gboolean wall_upload; /* map changed, upload on next render */

  /* uniforms */
  float origin[2];
  int n_shapes;
  float rect[MAX_SHAPES][4]; /* x, y, w, h */
  float sa[MAX_SHAPES][4];   /* radius, press, lens, tint alpha */
  float sb[MAX_SHAPES][4];   /* dim, glow 0..1, glow x, glow y (logical) */
  float sc[MAX_SHAPES][4];   /* frost (logical px), -, -, - */
  float params[N_PARAMS];
  float tint[3];

  gboolean debug;
  guint render_count;
};

enum {
  PROP_0,
  PROP_FB_WIDTH,
  PROP_FB_HEIGHT,
  PROP_SURFACE_SCALE,
  PROP_TEXTURE,
  PROP_DEBUG,
  PROP_RENDER_COUNT,
  PROP_HAS_BACKDROP,
  N_PROPS
};
static GParamSpec *props[N_PROPS];

G_DEFINE_FINAL_TYPE(GlassArea, glass_area, GTK_TYPE_WIDGET)

static const char *VERT_SRC =
    "void main() {\n"
    "  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));\n"
    "  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);\n"
    "}\n";

/* Physical px throughout: p = gl_FragCoord (y down, pixel centres at +0.5).
 * Model: each shape is a slab of glass whose top surface rises across the
 * bezel with h(t) = (1 - (1 - t)^4)^(1/4) (t = 0 outer edge, 1 inner edge) and
 * is flat inside. A vertical view ray refracts at that surface (Snell, IOR) and
 * travels `thickness` to the backdrop, so the flat centre is undisplaced and
 * the rim pulls content inward (magnifies). Shapes merge by smooth-min. */
static const char *FRAG_SRC =
    "uniform vec2 u_fb_size;\n"
    "uniform float u_scale;\n"
    "uniform vec2 u_origin;\n"
    "uniform sampler2D u_wall;\n"
    "uniform vec2 u_wall_size;\n"
    "uniform int u_n;\n"
    "uniform vec4 u_rect[8];\n"
    "uniform vec4 u_sa[8];\n"
    "uniform vec4 u_sb[8];\n"
    "uniform vec4 u_sc[8];\n"
    "uniform vec4 u_p[5];\n"
    "uniform vec3 u_tint;\n"
    "out vec4 frag;\n"
    "#define BEZEL      (u_p[0].x * u_scale)\n"
    "#define THICK      (u_p[0].y * u_scale)\n"
    "#define IOR        u_p[0].z\n"
    "#define SPECULAR   u_p[0].w\n"
    "#define LIGHT      radians(u_p[1].x)\n"
    "#define RIM        (u_p[1].y * u_scale)\n"
    "#define MERGE      (u_p[1].z * u_scale)\n"
    "#define SHADOW     u_p[1].w\n"
    "#define SHADOW_R   (u_p[2].x * u_scale)\n"
    "#define SHADOW_Y   (u_p[2].y * u_scale)\n"
    "#define EDGE_SHADE u_p[2].z\n"
    "#define CHROMA     u_p[2].w\n"
    "#define SQUIRCLE   u_p[3].x\n"
    "#define SQUISH     u_p[3].y\n"
    "#define SECONDARY  u_p[3].z\n"
    "#define PATTERN    u_p[3].w\n"
    "#define PROFILE    u_p[4].x\n"
    "#define FROST      (u_p[4].y * u_scale)\n"
    "#define GLOW       u_p[4].z\n"
    "#define GLOW_R     (u_p[4].w * u_scale)\n"
    "\n"
    "float sd_shape(vec2 p, int i) {\n"
    "  vec4 r = u_rect[i] * u_scale;\n"
    "  vec2 b = r.zw * 0.5;\n"
    "  vec2 c = r.xy + b;\n"
    "  float press = u_sa[i].y;\n"
    "  b *= vec2(1.0 + SQUISH * press, 1.0 - SQUISH * press);\n"
    "  float rad = min(u_sa[i].x * u_scale, min(b.x, b.y));\n"
    "  vec2 q = abs(p - c) - b + rad;\n"
    "  vec2 m = max(q, 0.0);\n"
    "  float n = SQUIRCLE;\n"
    "  float corner = n <= 2.0 ? length(m) : pow(pow(m.x, n) + pow(m.y, n), 1.0 / n);\n"
    "  return corner + min(max(q.x, q.y), 0.0) - rad;\n"
    "}\n"
    "\n"
    "/* smooth union of all shapes; a = blended (lens, tint, dim, press) */\n"
    "float field(vec2 p, out vec4 a) {\n"
    "  float d = 1e6;\n"
    "  a = vec4(0.0);\n"
    "  float k = MERGE;\n"
    "  for (int i = 0; i < 8; i++) {\n"
    "    if (i >= u_n) break;\n"
    "    float di = sd_shape(p, i);\n"
    "    vec4 ai = vec4(u_sa[i].z, u_sa[i].w, u_sb[i].x, u_sa[i].y);\n"
    "    if (i == 0) { d = di; a = ai; continue; }\n"
    "    float h = k > 0.0 ? clamp(0.5 + 0.5 * (di - d) / k, 0.0, 1.0) : (d <= di ? 1.0 : 0.0);\n"
    "    d = mix(di, d, h) - k * h * (1.0 - h);\n"
    "    a = mix(ai, a, h);\n"
    "  }\n"
    "  return d;\n"
    "}\n"
    "float field_d(vec2 p) { vec4 a; return field(p, a); }\n"
    "\n"
    "vec3 wall_at(vec2 p) {\n"
    "  return texelFetch(u_wall, ivec2(floor(u_origin * u_scale + p)), 0).rgb;\n"
    "}\n"
    "vec3 wall_lerp(vec2 p) {\n"
    "  return texture(u_wall, (u_origin * u_scale + p) / u_wall_size).rgb;\n"
    "}\n"
    "\n"
    "vec4 pattern() {\n"
    "  ivec2 p = ivec2(gl_FragCoord.xy);\n"
    "  ivec2 s = ivec2(u_fb_size);\n"
    "  int ring = min(min(p.x, p.y), min(s.x - 1 - p.x, s.y - 1 - p.y));\n"
    "  if (ring == 0) return vec4(1.0, 0.0, 0.0, 1.0);\n"
    "  if (ring == 1) return vec4(0.0, 1.0, 0.0, 1.0);\n"
    "  int bit = p.x < s.x / 2 ? p.x % 2 : p.y % 2;\n"
    "  float v = bit == 0 ? 1.0 : 0.0;\n"
    "  return vec4(v, v, v, 1.0);\n"
    "}\n"
    "\n"
    "/* inward-pointing backdrop displacement of a vertical view ray at p (physical px):\n"
    " * the ray refracts at the bezel surface (Snell, IOR) and travels `thick` to the\n"
    " * backdrop. Zero in the flat centre and outside the shape. */\n"
    "vec2 disp_at(vec2 p, float thick) {\n"
    "  float d = field_d(p);\n"
    "  float u = max(-d, 0.0);\n"
    "  float t = BEZEL > 0.0 ? clamp(u / BEZEL, 0.0, 1.0) : 1.0;\n"
    "  if (t >= 1.0 || thick <= 0.0) return vec2(0.0);\n"
    "  const float e = 0.5;\n"
    "  vec2 g = vec2(field_d(p + vec2(e, 0.0)) - field_d(p - vec2(e, 0.0)),\n"
    "                field_d(p + vec2(0.0, e)) - field_d(p - vec2(0.0, e)));\n"
    "  vec2 o = length(g) > 1e-6 ? normalize(g) : vec2(0.0);\n"
    "  float s = 1.0 - max(t, 1e-4);\n"
    "  /* h'(t): the squircle's slope is unbounded at the outer edge (the rim folds);\n"
    "   * 1-(1-t)^n starts at slope n and eases to 0, so the bend stays liquid */\n"
    "  float hp = PROFILE > 0.0 ? PROFILE * pow(s, PROFILE - 1.0)\n"
    "                           : s * s * s * pow(max(1.0 - s * s * s * s, 1e-6), -0.75);\n"
    "  float slope = thick / BEZEL * hp;\n"
    "  vec3 n = normalize(vec3(o * slope, 1.0));\n"
    "  vec3 r = refract(vec3(0.0, 0.0, -1.0), n, 1.0 / IOR);\n"
    "  return r.xy / max(-r.z, 1e-3) * thick;\n"
    "}\n"
    "\n"
    "/* backdrop at a displaced point, bilinear, with the chroma split and frost */\n"
    "vec3 wall_disp(vec2 q, vec2 dv) {\n"
    "  vec3 c;\n"
    "  if (CHROMA > 0.0)\n"
    "    c = vec3(wall_lerp(q + dv * (1.0 - CHROMA)).r, wall_lerp(q + dv).g,\n"
    "             wall_lerp(q + dv * (1.0 + CHROMA)).b);\n"
    "  else\n"
    "    c = wall_lerp(q + dv);\n"
    "  return c;\n"
    "}\n"
    "vec3 frosted(vec2 q, float r) {\n"
    "  /* a disk blur: 16 bilinear taps on a golden-angle spiral, area-uniform, so a wide\n"
    "   * radius washes detail out evenly instead of ghosting it on a ring */\n"
    "  vec3 c = vec3(0.0);\n"
    "  for (int i = 0; i < 16; i++) {\n"
    "    float a = float(i) * 2.39996;\n"
    "    float rr = r * sqrt((float(i) + 0.5) / 16.0);\n"
    "    c += wall_lerp(q + rr * vec2(cos(a), sin(a)));\n"
    "  }\n"
    "  return c / 16.0;\n"
    "}\n"
    "/* per-shape frost (busy backdrops) of the shape nearest p, never below the preset's */\n"
    "float frost_at(vec2 p) {\n"
    "  float best = 1e6, f = 0.0;\n"
    "  for (int i = 0; i < 8; i++) {\n"
    "    if (i >= u_n) break;\n"
    "    float di = sd_shape(p, i);\n"
    "    if (di < best) { best = di; f = u_sc[i].x; }\n"
    "  }\n"
    "  return max(FROST, f * u_scale);\n"
    "}\n"
    "\n"
    "void main() {\n"
    "  if (PATTERN > 0.5) { frag = pattern(); return; }\n"
    "  vec2 p = gl_FragCoord.xy;\n"
    "  vec4 a;\n"
    "  float d = field(p, a);\n"
    "  float lens = a.x, tint = a.y, dim = a.z;\n"
    "  float shadow = SHADOW * lens;\n"
    "  float reach = 1.0 + (shadow > 0.0 ? 3.0 * SHADOW_R + abs(SHADOW_Y) : 0.0);\n"
    "  if (u_n == 0 || d > reach) { frag = vec4(0.0); return; }\n"
    "  float cov = clamp(0.5 - d, 0.0, 1.0);\n"
    "\n"
    "  /* outward normal of the merged shape */\n"
    "  const float e = 0.5;\n"
    "  vec2 g = vec2(field_d(p + vec2(e, 0.0)) - field_d(p - vec2(e, 0.0)),\n"
    "                field_d(p + vec2(0.0, e)) - field_d(p - vec2(0.0, e)));\n"
    "  vec2 o = length(g) > 1e-6 ? normalize(g) : vec2(0.0);\n"
    "  float u = max(-d, 0.0); /* px inside the edge */\n"
    "  float t = BEZEL > 0.0 ? clamp(u / BEZEL, 0.0, 1.0) : 1.0;\n"
    "\n"
    "  bool has_wall = u_wall_size.x > 0.0;\n"
    "  vec3 base = has_wall ? wall_at(p) : vec3(0.0);\n"
    "  vec3 col = base;\n"
    "  float thick = THICK * lens;\n"
    "  float frost = frost_at(p) * lens;\n"
    "  if (has_wall && thick > 0.0 && t < 1.0) {\n"
    "    vec2 dv = disp_at(p, thick);\n"
    "    /* where the displacement changes fast the rim compresses the backdrop and one\n"
    "     * bilinear tap aliases (jagged diagonals): average 4 rotated-grid subsamples,\n"
    "     * each refracted on its own. Blend in only by how much the map varies, so a\n"
    "     * near-identity mapping stays a single exact-centred tap. */\n"
    "    vec2 o1 = vec2(0.125, 0.375), o2 = vec2(-0.375, 0.125);\n"
    "    vec2 q0 = p + o1, q1 = p - o1, q2 = p + o2, q3 = p - o2;\n"
    "    vec2 d0 = disp_at(q0, thick), d1 = disp_at(q1, thick), d2 = disp_at(q2, thick), d3 = disp_at(q3, thick);\n"
    "    float spread = max(max(length(d0 - d1), length(d2 - d3)), max(length(d0 - dv), length(d2 - dv)));\n"
    "    vec3 one = wall_disp(p, dv);\n"
    "    vec3 ss = 0.25 * (wall_disp(q0, d0) + wall_disp(q1, d1) + wall_disp(q2, d2) + wall_disp(q3, d3));\n"
    "    col = mix(one, ss, smoothstep(0.05, 0.4, spread));\n"
    "    if (frost > 0.0) col = frosted(p + dv, frost);\n"
    "  } else if (has_wall && frost > 0.0) {\n"
    "    col = frosted(p, frost);\n"
    "  }\n"
    "\n"
    "  /* adaptive tint (alpha chosen per shape from the backdrop luminance) */\n"
    "  if (has_wall) {\n"
    "    col = mix(col, u_tint, tint * lens);\n"
    "  } else {\n"
    "    col = u_tint; /* no backdrop yet: plain material */\n"
    "  }\n"
    "  col *= 1.0 - dim * lens; /* dimming layer, only under light content over bright backdrops */\n"
    "\n"
    "  /* press light: a soft brightening that spreads from the press point */\n"
    "  if (GLOW > 0.0) {\n"
    "    float gl = 0.0;\n"
    "    for (int i = 0; i < 8; i++) {\n"
    "      if (i >= u_n) break;\n"
    "      float gi = u_sb[i].y;\n"
    "      if (gi <= 0.0) continue;\n"
    "      float rr = max(GLOW_R * (0.35 + 0.65 * gi), 1.0);\n"
    "      vec2 dp = p - u_sb[i].zw * u_scale;\n"
    "      float inside = clamp(0.5 - sd_shape(p, i), 0.0, 1.0);\n"
    "      gl = max(gl, gi * inside * exp(-dot(dp, dp) / (2.0 * rr * rr)));\n"
    "    }\n"
    "    col = 1.0 - (1.0 - col) * (1.0 - GLOW * gl * lens); /* screen */\n"
    "  }\n"
    "\n"
    "  /* inner edge shading */\n"
    "  float bez = BEZEL > 0.0 ? 1.0 - smoothstep(0.0, BEZEL, u) : 0.0;\n"
    "  col *= 1.0 - EDGE_SHADE * lens * bez * bez;\n"
    "\n"
    "  /* specular: a thin crisp line along the perimeter. A lobe toward the light, a\n"
    "   * fainter counter-lobe on the far edge, and a faint floor so the whole outline\n"
    "   * reads; the lobes fade smoothly into the floor between them. */\n"
    "  vec2 L = vec2(cos(LIGHT), -sin(LIGHT));\n"
    "  float facing = dot(o, L);\n"
    "  float rim = 0.0;\n"
    "  if (RIM > 0.0) { float x = clamp(1.0 - u / RIM, 0.0, 1.0); rim = x * x * (3.0 - 2.0 * x); }\n"
    "  float lobe = pow(max(facing, 0.0), 2.0) + SECONDARY * pow(max(-facing, 0.0), 2.0);\n"
    "  float spec = SPECULAR * lens * rim * (0.15 + 0.85 * lobe);\n"
    "  col = col + (1.0 - col) * min(spec, 1.0); /* screen: bright, never clips to a flat band */\n"
    "\n"
    "  /* soft outer shadow, below the glass */\n"
    "  vec3 outside = base;\n"
    "  float alpha_out = has_wall ? 1.0 : 0.0;\n"
    "  if (shadow > 0.0) {\n"
    "    float ds = max(field_d(p - vec2(0.0, SHADOW_Y)), 0.0);\n"
    "    float sh = shadow * exp(-(ds * ds) / max(2.0 * SHADOW_R * SHADOW_R, 1e-3));\n"
    "    if (has_wall) outside = base * (1.0 - sh);\n"
    "    else { outside = vec3(0.0); alpha_out = sh; }\n"
    "  }\n"
    "\n"
    "  if (has_wall) {\n"
    "    /* opaque: composite against the known backdrop here, so edge pixels never\n"
    "     * go through the compositor's rounding */\n"
    "    frag = vec4(mix(outside, col, cov), 1.0);\n"
    "  } else {\n"
    "    /* premultiplied: material over whatever is on screen */\n"
    "    float ga = cov * clamp(tint + 0.25, 0.0, 1.0);\n"
    "    float aa = ga + alpha_out * (1.0 - ga);\n"
    "    frag = vec4(col * ga, aa);\n"
    "  }\n"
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

/* GLASS_TRACE=1: log what dirties the area and why each frame renders */
static gboolean trace(void) {
  static int on = -1;
  if (on < 0) on = g_getenv("GLASS_TRACE") != NULL;
  return on;
}

#define invalidate(self) invalidate_from(self, G_STRFUNC)
static void invalidate_from(GlassArea *self, const char *why) {
  if (trace()) g_message("glass: dirty from %s", why);
  self->dirty = TRUE;
  gtk_widget_queue_draw(GTK_WIDGET(self));
}

/* ---------- backdrop ---------- */

#define GLW_HEADER 12

static void upload_wall(GlassArea *self) {
  self->wall_upload = FALSE;
  if (!self->wall_map) {
    if (self->wall_tex) glDeleteTextures(1, &self->wall_tex);
    self->wall_tex = 0;
    return;
  }
  const guint8 *px = (const guint8 *)g_mapped_file_get_contents(self->wall_map) + GLW_HEADER;
  if (!self->wall_tex) {
    glGenTextures(1, &self->wall_tex);
    glBindTexture(GL_TEXTURE_2D, self->wall_tex);
    /* LINEAR only matters for displaced samples; undisplaced ones use texelFetch */
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  } else {
    glBindTexture(GL_TEXTURE_2D, self->wall_tex);
  }
  glPixelStorei(GL_UNPACK_ALIGNMENT, 4);
  glPixelStorei(GL_UNPACK_ROW_LENGTH, 0);
  glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, self->wall_w, self->wall_h, 0, GL_RGBA, GL_UNSIGNED_BYTE, px);
  glBindTexture(GL_TEXTURE_2D, 0);
}

/* ---------- rendering ---------- */

static GdkTexture *render_frame(GlassArea *self, int fb_w, int fb_h, double scale) {
  gdk_gl_context_make_current(self->context);
  if (self->wall_upload) upload_wall(self);

  GlassTex *slot = acquire_texture(self, fb_w, fb_h);
  if (!slot) return NULL;

  glBindFramebuffer(GL_FRAMEBUFFER, self->fbo);
  glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, slot->id, 0);
  glViewport(0, 0, fb_w, fb_h);
  glDisable(GL_BLEND);
  glUseProgram(self->program);
  glUniform2f(self->u.fb_size, (float)fb_w, (float)fb_h);
  glUniform1f(self->u.scale, (float)scale);
  glUniform2fv(self->u.origin, 1, self->origin);
  glUniform2f(self->u.wall_size, self->wall_tex ? (float)self->wall_w : 0.f,
              self->wall_tex ? (float)self->wall_h : 0.f);
  glUniform1i(self->u.n, self->n_shapes);
  glUniform4fv(self->u.rect, MAX_SHAPES, &self->rect[0][0]);
  glUniform4fv(self->u.sa, MAX_SHAPES, &self->sa[0][0]);
  glUniform4fv(self->u.sb, MAX_SHAPES, &self->sb[0][0]);
  glUniform4fv(self->u.sc, MAX_SHAPES, &self->sc[0][0]);
  glUniform4fv(self->u.p, N_PARAMS / 4, self->params);
  glUniform3fv(self->u.tint, 1, self->tint);
  glActiveTexture(GL_TEXTURE0);
  glBindTexture(GL_TEXTURE_2D, self->wall_tex);
  glUniform1i(self->u.wall, 0);
  glBindVertexArray(self->vao);
  glDrawArrays(GL_TRIANGLES, 0, 3);
  glBindVertexArray(0);
  glBindTexture(GL_TEXTURE_2D, 0);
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
  self->render_count++;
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
    if (trace())
      g_message("glass: render (dirty %d, texture %d, fb %dx%d -> %dx%d)", self->dirty, self->texture != NULL,
                self->fb_width, self->fb_height, fb_w, fb_h);
    GdkTexture *tex = render_frame(self, fb_w, fb_h, scale);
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
  invalidate(self);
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
  GLuint p = self->program;
  self->u.fb_size = glGetUniformLocation(p, "u_fb_size");
  self->u.scale = glGetUniformLocation(p, "u_scale");
  self->u.origin = glGetUniformLocation(p, "u_origin");
  self->u.wall = glGetUniformLocation(p, "u_wall");
  self->u.wall_size = glGetUniformLocation(p, "u_wall_size");
  self->u.n = glGetUniformLocation(p, "u_n");
  self->u.rect = glGetUniformLocation(p, "u_rect");
  self->u.sa = glGetUniformLocation(p, "u_sa");
  self->u.sb = glGetUniformLocation(p, "u_sb");
  self->u.sc = glGetUniformLocation(p, "u_sc");
  self->u.p = glGetUniformLocation(p, "u_p");
  self->u.tint = glGetUniformLocation(p, "u_tint");
  glGenVertexArrays(1, &self->vao);
  glGenFramebuffers(1, &self->fbo);
  self->wall_upload = self->wall_map != NULL;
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
    if (self->wall_tex) glDeleteTextures(1, &self->wall_tex);
    if (self->fbo) glDeleteFramebuffers(1, &self->fbo);
    if (self->vao) glDeleteVertexArrays(1, &self->vao);
    if (self->program) glDeleteProgram(self->program);
    gdk_gl_context_clear_current();
  }
  self->fbo = self->vao = self->program = self->wall_tex = 0;
  g_clear_object(&self->context);

  if (self->surface && self->scale_handler) g_signal_handler_disconnect(self->surface, self->scale_handler);
  self->scale_handler = 0;
  self->surface = NULL;

  GTK_WIDGET_CLASS(glass_area_parent_class)->unrealize(widget);
}

static void glass_area_finalize(GObject *obj) {
  GlassArea *self = GLASS_AREA(obj);
  g_clear_error(&self->error);
  g_clear_pointer(&self->wall_map, g_mapped_file_unref);
  G_OBJECT_CLASS(glass_area_parent_class)->finalize(obj);
}

static void glass_area_get_property(GObject *obj, guint id, GValue *value, GParamSpec *pspec) {
  GlassArea *self = GLASS_AREA(obj);
  switch (id) {
    case PROP_FB_WIDTH: g_value_set_int(value, self->fb_width); break;
    case PROP_FB_HEIGHT: g_value_set_int(value, self->fb_height); break;
    case PROP_SURFACE_SCALE: g_value_set_double(value, self->surface_scale); break;
    case PROP_TEXTURE: g_value_set_object(value, self->debug ? self->texture : NULL); break;
    case PROP_DEBUG: g_value_set_boolean(value, self->debug); break;
    case PROP_RENDER_COUNT: g_value_set_uint(value, self->render_count); break;
    case PROP_HAS_BACKDROP: g_value_set_boolean(value, self->wall_map != NULL); break;
    default: G_OBJECT_WARN_INVALID_PROPERTY_ID(obj, id, pspec);
  }
}

static void glass_area_set_property(GObject *obj, guint id, const GValue *value, GParamSpec *pspec) {
  GlassArea *self = GLASS_AREA(obj);
  switch (id) {
    case PROP_DEBUG: self->debug = g_value_get_boolean(value); break;
    default: G_OBJECT_WARN_INVALID_PROPERTY_ID(obj, id, pspec);
  }
}

static void glass_area_class_init(GlassAreaClass *klass) {
  GObjectClass *oc = G_OBJECT_CLASS(klass);
  GtkWidgetClass *wc = GTK_WIDGET_CLASS(klass);

  oc->get_property = glass_area_get_property;
  oc->set_property = glass_area_set_property;
  oc->finalize = glass_area_finalize;
  wc->realize = glass_area_realize;
  wc->unrealize = glass_area_unrealize;
  /* no size_allocate: GTK re-allocates us whenever any sibling relayouts (a label
   * changing text), and snapshot() already re-renders when the fb size changes */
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
   * The last rendered frame. Debug only: %NULL unless #GlassArea:debug is set.
   */
  props[PROP_TEXTURE] = g_param_spec_object("texture", NULL, NULL, GDK_TYPE_TEXTURE,
                                            G_PARAM_READABLE | G_PARAM_STATIC_STRINGS);
  /**
   * GlassArea:debug:
   *
   * Exposes #GlassArea:texture (tests only).
   */
  props[PROP_DEBUG] = g_param_spec_boolean("debug", NULL, NULL, FALSE,
                                           G_PARAM_READWRITE | G_PARAM_CONSTRUCT_ONLY | G_PARAM_STATIC_STRINGS);
  /**
   * GlassArea:render-count:
   *
   * Frames rendered on the GPU since creation (for power checks).
   */
  props[PROP_RENDER_COUNT] = g_param_spec_uint("render-count", NULL, NULL, 0, G_MAXUINT, 0,
                                               G_PARAM_READABLE | G_PARAM_STATIC_STRINGS);
  /**
   * GlassArea:has-backdrop:
   *
   * Whether a wallpaper (GLW1 file) is loaded.
   */
  props[PROP_HAS_BACKDROP] = g_param_spec_boolean("has-backdrop", NULL, NULL, FALSE,
                                                  G_PARAM_READABLE | G_PARAM_STATIC_STRINGS);
  g_object_class_install_properties(oc, N_PROPS, props);
}

static void glass_area_init(GlassArea *self) {
  /* neutral defaults: no optics until JS sends its config */
  self->params[2] = 1.5f;  /* ior */
  self->params[12] = 2.0f; /* squircle */
}

GtkWidget *glass_area_new(void) { return g_object_new(GLASS_TYPE_AREA, NULL); }

/**
 * glass_area_get_error:
 * @self: a #GlassArea
 *
 * Returns: (nullable) (transfer none): why GL setup failed, or %NULL
 */
const GError *glass_area_get_error(GlassArea *self) { return self->error; }

/* ---------- public setters (each redraws only if a value changed) ---------- */

static gboolean set_floats(float *dst, const float *src, int n) {
  if (memcmp(dst, src, n * sizeof(float)) == 0) return FALSE;
  memcpy(dst, src, n * sizeof(float));
  return TRUE;
}

/**
 * glass_area_load_backdrop:
 * @self: a #GlassArea
 * @path: a GLW1 file written by glass-wallprep
 * @error: return location for a #GError
 *
 * Loads the wallpaper as shown on this output (physical px). The file stays
 * mapped (for glass_area_measure_luminance()); it may be replaced on disk
 * afterwards.
 *
 * Returns: %TRUE on success
 */
gboolean glass_area_load_backdrop(GlassArea *self, const char *path, GError **error) {
  GMappedFile *map = g_mapped_file_new(path, FALSE, error);
  if (!map) return FALSE;
  gsize len = g_mapped_file_get_length(map);
  const guint8 *d = (const guint8 *)g_mapped_file_get_contents(map);
  guint32 w = 0, h = 0;
  if (len >= GLW_HEADER && memcmp(d, "GLW1", 4) == 0) {
    w = GUINT32_FROM_LE(*(const guint32 *)(d + 4));
    h = GUINT32_FROM_LE(*(const guint32 *)(d + 8));
  }
  if (w == 0 || h == 0 || w > 16384 || h > 16384 || len != GLW_HEADER + (gsize)w * h * 4) {
    g_set_error(error, G_IO_ERROR, G_IO_ERROR_INVALID_DATA, "%s: not a GLW1 file", path);
    g_mapped_file_unref(map);
    return FALSE;
  }
  g_clear_pointer(&self->wall_map, g_mapped_file_unref);
  self->wall_map = map;
  self->wall_w = (int)w;
  self->wall_h = (int)h;
  self->wall_upload = TRUE;
  g_object_notify_by_pspec(G_OBJECT(self), props[PROP_HAS_BACKDROP]);
  invalidate(self);
  return TRUE;
}

/**
 * glass_area_clear_backdrop:
 * @self: a #GlassArea
 *
 * Drops the wallpaper: shapes draw the plain material (no refraction).
 */
void glass_area_clear_backdrop(GlassArea *self) {
  if (!self->wall_map) return;
  g_clear_pointer(&self->wall_map, g_mapped_file_unref);
  self->wall_upload = TRUE;
  g_object_notify_by_pspec(G_OBJECT(self), props[PROP_HAS_BACKDROP]);
  invalidate(self);
}

static float srgb_to_linear(float c) {
  return c <= 0.04045f ? c / 12.92f : powf((c + 0.055f) / 1.055f, 2.4f);
}

/**
 * glass_area_measure_detail:
 * @self: a #GlassArea
 * @x: logical x, relative to the area
 * @y: logical y
 * @width: logical width
 * @height: logical height
 *
 * How busy the backdrop is over a logical rect: the mean absolute difference
 * between neighbouring pixels' sRGB luma (0 = flat or a smooth gradient,
 * ~0.5 = 1px black/white stripes).
 *
 * Returns: the detail level, or -1 without a backdrop
 */
double glass_area_measure_detail(GlassArea *self, double x, double y, double width, double height) {
  if (!self->wall_map) return -1;
  double s = self->surface ? gdk_surface_get_scale(self->surface) : 1.0;
  int x0 = CLAMP((int)floor((self->origin[0] + x) * s), 0, self->wall_w);
  int y0 = CLAMP((int)floor((self->origin[1] + y) * s), 0, self->wall_h);
  int x1 = CLAMP((int)ceil((self->origin[0] + x + width) * s), 0, self->wall_w);
  int y1 = CLAMP((int)ceil((self->origin[1] + y + height) * s), 0, self->wall_h);
  if (x1 - x0 < 2 || y1 - y0 < 2) return -1;
  const guint8 *px = (const guint8 *)g_mapped_file_get_contents(self->wall_map) + GLW_HEADER;
#define LUMA(p) ((0.2126 * (p)[0] + 0.7152 * (p)[1] + 0.0722 * (p)[2]) / 255.0)
  double sum = 0;
  for (int yy = y0; yy < y1 - 1; yy++) {
    const guint8 *row = px + ((gsize)yy * self->wall_w + x0) * 4;
    const guint8 *below = row + (gsize)self->wall_w * 4;
    for (int xx = x0; xx < x1 - 1; xx++, row += 4, below += 4) {
      double l = LUMA(row);
      sum += fabs(LUMA(row + 4) - l) + fabs(LUMA(below) - l);
    }
  }
#undef LUMA
  return sum / (2.0 * (x1 - x0 - 1) * (y1 - y0 - 1));
}

/**
 * glass_area_measure_quantile:
 * @self: a #GlassArea
 * @x: logical x, relative to the area
 * @y: logical y
 * @width: logical width
 * @height: logical height
 * @q: quantile 0..1 (0.1 = the luminance the darkest 10% of pixels stay under)
 *
 * Linear luminance of the backdrop at quantile @q over a logical rect: what
 * content over a busy backdrop has to stand out against, where the mean hides
 * the dark and bright parts.
 *
 * Returns: the luminance (0..1), or -1 without a backdrop
 */
double glass_area_measure_quantile(GlassArea *self, double x, double y, double width, double height, double q) {
  if (!self->wall_map) return -1;
  double s = self->surface ? gdk_surface_get_scale(self->surface) : 1.0;
  int x0 = CLAMP((int)floor((self->origin[0] + x) * s), 0, self->wall_w);
  int y0 = CLAMP((int)floor((self->origin[1] + y) * s), 0, self->wall_h);
  int x1 = CLAMP((int)ceil((self->origin[0] + x + width) * s), 0, self->wall_w);
  int y1 = CLAMP((int)ceil((self->origin[1] + y + height) * s), 0, self->wall_h);
  if (x1 <= x0 || y1 <= y0) return -1;
  enum { BINS = 1024 };
  guint hist[BINS] = {0};
  const guint8 *px = (const guint8 *)g_mapped_file_get_contents(self->wall_map) + GLW_HEADER;
  for (int yy = y0; yy < y1; yy++) {
    const guint8 *row = px + ((gsize)yy * self->wall_w + x0) * 4;
    for (int xx = x0; xx < x1; xx++, row += 4) {
      double l = 0.2126 * srgb_to_linear(row[0] / 255.f) + 0.7152 * srgb_to_linear(row[1] / 255.f) +
                 0.0722 * srgb_to_linear(row[2] / 255.f);
      hist[CLAMP((int)(l * (BINS - 1) + 0.5), 0, BINS - 1)]++;
    }
  }
  guint64 want = (guint64)(CLAMP(q, 0.0, 1.0) * (double)(x1 - x0) * (y1 - y0));
  guint64 acc = 0;
  for (int i = 0; i < BINS; i++) {
    acc += hist[i];
    if (acc > want || i == BINS - 1) return (double)i / (BINS - 1);
  }
  return 1;
}

/**
 * glass_area_measure_luminance:
 * @self: a #GlassArea
 * @x: logical x, relative to the area
 * @y: logical y, relative to the area
 * @width: logical width
 * @height: logical height
 *
 * Mean relative luminance (linear light, 0..1) of the loaded backdrop under
 * the rect. Meant to be called once per wallpaper/layout, not per frame.
 *
 * Returns: the luminance, or -1 if there is no backdrop or the rect is empty
 */
double glass_area_measure_luminance(GlassArea *self, double x, double y, double width, double height) {
  if (!self->wall_map) return -1;
  double s = self->surface ? gdk_surface_get_scale(self->surface) : 1.0;
  int x0 = (int)floor((self->origin[0] + x) * s), y0 = (int)floor((self->origin[1] + y) * s);
  int x1 = (int)ceil((self->origin[0] + x + width) * s), y1 = (int)ceil((self->origin[1] + y + height) * s);
  x0 = CLAMP(x0, 0, self->wall_w);
  x1 = CLAMP(x1, 0, self->wall_w);
  y0 = CLAMP(y0, 0, self->wall_h);
  y1 = CLAMP(y1, 0, self->wall_h);
  if (x1 <= x0 || y1 <= y0) return -1;
  static float lut[256];
  static gsize lut_init = 0;
  if (g_once_init_enter(&lut_init)) {
    for (int i = 0; i < 256; i++) lut[i] = srgb_to_linear(i / 255.f);
    g_once_init_leave(&lut_init, 1);
  }
  const guint8 *px = (const guint8 *)g_mapped_file_get_contents(self->wall_map) + GLW_HEADER;
  double sum = 0;
  for (int yy = y0; yy < y1; yy++) {
    const guint8 *row = px + ((gsize)yy * self->wall_w + x0) * 4;
    for (int xx = x0; xx < x1; xx++, row += 4)
      sum += 0.2126 * lut[row[0]] + 0.7152 * lut[row[1]] + 0.0722 * lut[row[2]];
  }
  return sum / ((double)(x1 - x0) * (y1 - y0));
}

/**
 * glass_area_set_origin:
 * @self: a #GlassArea
 * @x: logical x of the area's top-left on its monitor
 * @y: logical y
 */
void glass_area_set_origin(GlassArea *self, double x, double y) {
  float v[2] = {(float)x, (float)y};
  if (set_floats(self->origin, v, 2)) invalidate(self);
}

/**
 * glass_area_set_shape_count:
 * @self: a #GlassArea
 * @n: number of shapes in use (0..8)
 */
void glass_area_set_shape_count(GlassArea *self, int n) {
  n = CLAMP(n, 0, MAX_SHAPES);
  if (n == self->n_shapes) return;
  self->n_shapes = n;
  invalidate(self);
}

/**
 * glass_area_set_shape:
 * @self: a #GlassArea
 * @index: shape index (0..7)
 * @x: logical x, relative to the area
 * @y: logical y
 * @width: logical width
 * @height: logical height
 * @radius: corner radius, logical px (clamped to half the short side)
 * @press: press squish 0..1
 * @lens: lens strength 0..1 (ramps the optics in; 0 = invisible)
 * @tint: tint alpha 0..1
 * @dim: dimming 0..1 (clear variant)
 */
void glass_area_set_shape(GlassArea *self, int index, double x, double y, double width, double height,
                          double radius, double press, double lens, double tint, double dim) {
  if (index < 0 || index >= MAX_SHAPES) return;
  float r[4] = {(float)x, (float)y, (float)width, (float)height};
  float a[4] = {(float)radius, (float)press, (float)lens, (float)tint};
  float b[4] = {(float)dim, self->sb[index][1], self->sb[index][2], self->sb[index][3]};
  gboolean changed = set_floats(self->rect[index], r, 4);
  changed |= set_floats(self->sa[index], a, 4);
  changed |= set_floats(self->sb[index], b, 4);
  if (changed && index < self->n_shapes) invalidate(self);
}

/**
 * glass_area_set_glow:
 * @self: a #GlassArea
 * @index: shape index (0..7)
 * @glow: press light 0..1 (0 = none)
 * @x: logical x of the press point, relative to the area
 * @y: logical y
 */
void glass_area_set_glow(GlassArea *self, int index, double glow, double x, double y) {
  if (index < 0 || index >= MAX_SHAPES) return;
  float b[3] = {(float)glow, (float)x, (float)y};
  if (set_floats(&self->sb[index][1], b, 3) && index < self->n_shapes) invalidate(self);
}

/**
 * glass_area_set_frost:
 * @self: a #GlassArea
 * @index: shape index (0..7)
 * @frost: backdrop blur radius for this shape, logical px (the preset's frost is the floor)
 */
void glass_area_set_frost(GlassArea *self, int index, double frost) {
  if (index < 0 || index >= MAX_SHAPES) return;
  float v = (float)frost;
  if (set_floats(&self->sc[index][0], &v, 1) && index < self->n_shapes) invalidate(self);
}

/**
 * glass_area_set_param:
 * @self: a #GlassArea
 * @name: tunable name (bezel, thickness, ior, specular, light-angle, rim-width,
 *   merge, shadow, shadow-radius, shadow-y, edge-shade, chroma, squircle,
 *   squish, secondary, pattern, profile, frost, glow, glow-radius)
 * @value: its value
 *
 * Returns: %FALSE if @name is unknown
 */
gboolean glass_area_set_param(GlassArea *self, const char *name, double value) {
  for (guint i = 0; i < N_PARAMS; i++) {
    if (strcmp(PARAM_NAMES[i], name) != 0) continue;
    float v = (float)value;
    if (set_floats(&self->params[i], &v, 1)) invalidate(self);
    return TRUE;
  }
  return FALSE;
}

/**
 * glass_area_set_tint_color:
 * @self: a #GlassArea
 * @r: red 0..1 (sRGB)
 * @g: green 0..1
 * @b: blue 0..1
 */
void glass_area_set_tint_color(GlassArea *self, double r, double g, double b) {
  float v[3] = {(float)r, (float)g, (float)b};
  if (set_floats(self->tint, v, 3)) invalidate(self);
}
