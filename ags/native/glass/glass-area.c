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
#define MAX_HL 24 /* states + platters (Control Center tiles, notification cards) */

/* Tunables, in the order of the u_p[] uniform (N_VEC4 x vec4). Keep in sync with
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
    "saturation",   /* 20 refracted backdrop saturation (1 = as is): the glass takes on its colour */
    "round-bezel",  /* 21 round shapes: bezel = this x half the short side (0 = fixed bezel) */
    "hl-bezel",     /* 22 highlight bezel for long highlights, logical px (round ones use round-bezel) */
    "hl-thickness", /* 23 highlight lens thickness, logical px */
    "hl-rim",       /* 24 highlight rim intensity 0..1 */
    "hl-lift",      /* 25 highlight body brightening (screen) 0..1 */
    "energy",       /* 26 open state: accent brightening at full energy 0..1 */
    "energy-rim",   /* 27 open state: rim boost at full energy, fraction */
    "refract",      /* 28 1 = full glass: refract and composite over the wallpaper (opaque);
                     *    0 = regular glass: no wallpaper, premultiplied over the screen */
    "rim-grow",     /* 29 regular glass: big surfaces get up to 1 + this x the rim width and a
                     *    brighter rim all round (0 = fixed; pills stay as they are) */
};
#define N_PARAMS G_N_ELEMENTS(PARAM_NAMES)
G_STATIC_ASSERT(N_PARAMS == 30);
#define N_VEC4 ((N_PARAMS + 3) / 4) /* u_p[] length; the tail of the last vec4 is padding */

struct _GlassArea {
  GtkWidget parent_instance;

  GdkGLContext *context;
  GError *error;
  GLuint program;
  GLuint vao;
  GLuint fbo;
  struct {
    GLint fb_size, scale, origin, wall, wall_size, n, rect, sa, sb, sc, p, tint, hn, hr, ha, hb, accent;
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
  float sc[MAX_SHAPES][4];   /* frost (logical px), energy 0..1, -, - */
  float params[N_VEC4 * 4];
  float tint[3];
  float accent[3];
  /* highlights: nested glass shapes inside the pills (active/hover/open states) */
  int n_hl;
  float hr[MAX_HL][4]; /* x, y, w, h (logical) */
  float ha[MAX_HL][4]; /* radius, tint alpha, lens 0..1, energy 0..1 */
  float hb[MAX_HL][4]; /* tint colour r, g, b (sRGB), platter (1 = static nested glass) */

  gint64 gpu_us; /* GLASS_TIME=1: the previous frame's GPU draw time (else 0) */
  gboolean query_ok;
  GLuint query;
  gboolean query_pending;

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
  PROP_GPU_US,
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
 * the rim pulls content inward (magnifies). Shapes merge by smooth-min.
 * Highlights (active/hover/open states) are capsules nested in the pills: tinted
 * through the same refracted backdrop, with their own small lens and thin rim. */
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
    "uniform vec4 u_p[8];\n"
    "uniform vec3 u_tint;\n"
    "uniform vec3 u_accent;\n"
    "uniform int u_hn;\n"
    "uniform vec4 u_hr[24];\n"
    "uniform vec4 u_ha[24];\n"
    "uniform vec4 u_hb[24];\n"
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
    "#define SAT        u_p[5].x\n"
    "#define ROUND_BEZ  u_p[5].y\n"
    "#define HL_BEZEL   (u_p[5].z * u_scale)\n"
    "#define HL_THICK   (u_p[5].w * u_scale)\n"
    "#define HL_RIM     u_p[6].x\n"
    "#define HL_LIFT    u_p[6].y\n"
    "#define ENERGY     u_p[6].z\n"
    "#define ENERGY_RIM u_p[6].w\n"
    "#define REFRACT    u_p[7].x\n"
    "#define RIM_GROW   u_p[7].y\n"
    "\n"
    "/* half size of shape i after the press squish, physical px */\n"
    "vec2 shape_half(int i) {\n"
    "  float press = u_sa[i].y;\n"
    "  return u_rect[i].zw * u_scale * 0.5 * vec2(1.0 + SQUISH * press, 1.0 - SQUISH * press);\n"
    "}\n"
    "\n"
    "/* rounded rect (corner exponent SQUIRCLE) centred at c with half size b: distance, and its\n"
    " * gradient (the outward normal) analytically, so a refracted sample costs one evaluation\n"
    " * instead of five */\n"
    "float sd_box_g(vec2 p, vec2 c, vec2 b, float rad, out vec2 g) {\n"
    "  vec2 dp = p - c;\n"
    "  vec2 q = abs(dp) - b + rad;\n"
    "  vec2 m = max(q, 0.0);\n"
    "  float n = SQUIRCLE;\n"
    "  float corner;\n"
    "  vec2 gc;\n"
    "  if (m.x > 0.0 && m.y > 0.0) {\n"
    "    if (n <= 2.0) {\n"
    "      corner = length(m);\n"
    "      gc = m / corner;\n"
    "    } else {\n"
    "      corner = pow(pow(m.x, n) + pow(m.y, n), 1.0 / n);\n"
    "      gc = normalize(pow(m, vec2(n - 1.0)));\n"
    "    }\n"
    "  } else {\n"
    "    corner = max(m.x, m.y);\n"
    "    gc = (m.x > 0.0 || (m.y <= 0.0 && q.x > q.y)) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);\n"
    "  }\n"
    "  g = gc * vec2(dp.x < 0.0 ? -1.0 : 1.0, dp.y < 0.0 ? -1.0 : 1.0);\n"
    "  return corner + min(max(q.x, q.y), 0.0) - rad;\n"
    "}\n"
    "float sd_shape_g(vec2 p, int i, out vec2 g) {\n"
    "  vec2 b = shape_half(i);\n"
    "  vec2 c = u_rect[i].xy * u_scale + u_rect[i].zw * u_scale * 0.5;\n"
    "  return sd_box_g(p, c, b, min(u_sa[i].x * u_scale, min(b.x, b.y)), g);\n"
    "}\n"
    "float sd_shape(vec2 p, int i) { vec2 g; return sd_shape_g(p, i, g); }\n"
    "\n"
    "/* bezel width of a shape with half size `hs`: `base` for long pills; round ones (aspect\n"
    " * toward 1) are almost all bezel, ROUND_BEZ x their radius, so they read as lenses */\n"
    "float shape_bezel(vec2 hs, float base) {\n"
    "  float s = min(hs.x, hs.y);\n"
    "  float aspect = max(hs.x, hs.y) / max(s, 1e-3);\n"
    "  float round_ = clamp((2.2 - aspect) / 1.2, 0.0, 1.0);\n"
    "  float b = ROUND_BEZ > 0.0 ? mix(base, max(base, ROUND_BEZ * s), round_) : base;\n"
    "  return min(b, s);\n"
    "}\n"
    "\n"
    "/* smooth union of all shapes, with its gradient g (the polynomial smooth-min's gradient is\n"
    " * exactly the mix of the two gradients); a = blended (lens, tint, dim, press),\n"
    " * e = blended (energy, bezel px, frost px, -) */\n"
    "float field(vec2 p, out vec4 a, out vec4 e, out vec2 g) {\n"
    "  float d = 1e6;\n"
    "  a = vec4(0.0);\n"
    "  e = vec4(0.0);\n"
    "  g = vec2(0.0);\n"
    "  float k = MERGE;\n"
    "  for (int i = 0; i < 8; i++) {\n"
    "    if (i >= u_n) break;\n"
    "    vec2 gi;\n"
    "    float di = sd_shape_g(p, i, gi);\n"
    "    vec4 ai = vec4(u_sa[i].z, u_sa[i].w, u_sb[i].x, u_sa[i].y);\n"
    "    vec4 ei = vec4(u_sc[i].y, shape_bezel(shape_half(i), BEZEL), u_sc[i].x * u_scale, 0.0);\n"
    "    if (i == 0) { d = di; a = ai; e = ei; g = gi; continue; }\n"
    "    float h = k > 0.0 ? clamp(0.5 + 0.5 * (di - d) / k, 0.0, 1.0) : (d <= di ? 1.0 : 0.0);\n"
    "    d = mix(di, d, h) - k * h * (1.0 - h);\n"
    "    a = mix(ai, a, h);\n"
    "    e = mix(ei, e, h);\n"
    "    g = mix(gi, g, h);\n"
    "  }\n"
    "  return d;\n"
    "}\n"
    "float field_dg(vec2 p, out vec2 g) {\n"
    "  float d = 1e6;\n"
    "  g = vec2(0.0);\n"
    "  float k = MERGE;\n"
    "  for (int i = 0; i < 8; i++) {\n"
    "    if (i >= u_n) break;\n"
    "    vec2 gi;\n"
    "    float di = sd_shape_g(p, i, gi);\n"
    "    if (i == 0) { d = di; g = gi; continue; }\n"
    "    float h = k > 0.0 ? clamp(0.5 + 0.5 * (di - d) / k, 0.0, 1.0) : (d <= di ? 1.0 : 0.0);\n"
    "    d = mix(di, d, h) - k * h * (1.0 - h);\n"
    "    g = mix(gi, g, h);\n"
    "  }\n"
    "  return d;\n"
    "}\n"
    "float field_d(vec2 p) { vec2 g; return field_dg(p, g); }\n"
    "\n"
    "/* highlight j: a capsule (rounded rect) nested in a pill */\n"
    "float sd_hl_g(vec2 p, int j, out vec2 g) {\n"
    "  vec2 b = u_hr[j].zw * u_scale * 0.5;\n"
    "  vec2 c = u_hr[j].xy * u_scale + b;\n"
    "  return sd_box_g(p, c, b, min(u_ha[j].x * u_scale, min(b.x, b.y)), g);\n"
    "}\n"
    "float sd_hl(vec2 p, int j) { vec2 g; return sd_hl_g(p, j, g); }\n"
    "int hl_nearest(vec2 p, out float hd) {\n"
    "  int j = -1;\n"
    "  hd = 1e6;\n"
    "  for (int i = 0; i < 24; i++) {\n"
    "    if (i >= u_hn) break;\n"
    "    if (u_hb[i].w > 0.5) continue; /* platters are drawn on their own, under it */\n"
    "    float di = sd_hl(p, i);\n"
    "    if (di < hd) { hd = di; j = i; }\n"
    "  }\n"
    "  return j;\n"
    "}\n"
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
    "/* a vertical view ray refracts at a bezel surface (outward normal o, t = 0 outer edge .. 1\n"
    " * inner edge, Snell, IOR) and travels `thick` to the backdrop: the inward displacement */\n"
    "vec2 bend(vec2 o, float t, float thick, float bez) {\n"
    "  float s = 1.0 - max(t, 1e-4);\n"
    "  /* h'(t): the squircle's slope is unbounded at the outer edge (the rim folds);\n"
    "   * 1-(1-t)^n starts at slope n and eases to 0, so the bend stays liquid */\n"
    "  float hp = PROFILE > 0.0 ? PROFILE * pow(s, PROFILE - 1.0)\n"
    "                           : s * s * s * pow(max(1.0 - s * s * s * s, 1e-6), -0.75);\n"
    "  float slope = thick / bez * hp;\n"
    "  vec3 n = normalize(vec3(o * slope, 1.0));\n"
    "  vec3 r = refract(vec3(0.0, 0.0, -1.0), n, 1.0 / IOR);\n"
    "  return r.xy / max(-r.z, 1e-3) * thick;\n"
    "}\n"
    "\n"
    "/* inward backdrop displacement at p (physical px) through the pills' bezel. Zero in the flat\n"
    " * centre and outside. */\n"
    "vec2 disp_at(vec2 p, float thick, float bez) {\n"
    "  if (thick <= 0.0 || bez <= 0.0) return vec2(0.0);\n"
    "  vec2 g;\n"
    "  float d = field_dg(p, g);\n"
    "  float t = clamp(max(-d, 0.0) / bez, 0.0, 1.0);\n"
    "  if (t >= 1.0) return vec2(0.0);\n"
    "  vec2 o = length(g) > 1e-6 ? normalize(g) : vec2(0.0);\n"
    "  return bend(o, t, thick, bez);\n"
    "}\n"
    "/* the same through highlight j's own bezel (a lens inside the lens) */\n"
    "vec2 hl_disp(vec2 p, int j, float thick, float bez) {\n"
    "  if (j < 0 || thick <= 0.0 || bez <= 0.0) return vec2(0.0);\n"
    "  vec2 g;\n"
    "  float d = sd_hl_g(p, j, g);\n"
    "  if (d >= 0.0) return vec2(0.0);\n"
    "  float t = clamp(-d / bez, 0.0, 1.0);\n"
    "  if (t >= 1.0) return vec2(0.0);\n"
    "  vec2 o = length(g) > 1e-6 ? normalize(g) : vec2(0.0);\n"
    "  return bend(o, t, thick, bez);\n"
    "}\n"
    "\n"
    "/* backdrop at a displaced point, bilinear, with the chroma split */\n"
    "vec3 wall_disp(vec2 q, vec2 dv) {\n"
    "  if (CHROMA > 0.0)\n"
    "    return vec3(wall_lerp(q + dv * (1.0 - CHROMA)).r, wall_lerp(q + dv).g,\n"
    "                wall_lerp(q + dv * (1.0 + CHROMA)).b);\n"
    "  return wall_lerp(q + dv);\n"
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
    "\n"
    "/* specular lobe for an outward normal o: toward the light, a fainter counter-lobe */\n"
    "float lobe_of(vec2 o) {\n"
    "  vec2 L = vec2(cos(LIGHT), -sin(LIGHT));\n"
    "  float f = dot(o, L);\n"
    "  return pow(max(f, 0.0), 2.0) + SECONDARY * pow(max(-f, 0.0), 2.0);\n"
    "}\n"
    "float rim_of(float u) {\n"
    "  if (RIM <= 0.0) return 0.0;\n"
    "  float x = clamp(1.0 - u / RIM, 0.0, 1.0);\n"
    "  return x * x * (3.0 - 2.0 * x);\n"
    "}\n"
    "\n"
    "/* the colour an energized glass glows: its own hue at full value, toward the accent by w */\n"
    "vec3 energize(vec3 c, float w) {\n"
    "  vec3 own = c / max(max(c.r, max(c.g, c.b)), 0.05);\n"
    "  return mix(clamp(own, 0.0, 1.0), u_accent, w);\n"
    "}\n"
    "\n"
    "/* press light at p: the strongest shape's soft spot spreading from its press point */\n"
    "float glow_at(vec2 p) {\n"
    "  float gl = 0.0;\n"
    "  for (int i = 0; i < 8; i++) {\n"
    "    if (i >= u_n) break;\n"
    "    float gi = u_sb[i].y;\n"
    "    if (gi <= 0.0) continue;\n"
    "    float rr = max(GLOW_R * (0.35 + 0.65 * gi), 1.0);\n"
    "    vec2 dp = p - u_sb[i].zw * u_scale;\n"
    "    float inside = clamp(0.5 - sd_shape(p, i), 0.0, 1.0);\n"
    "    gl = max(gl, gi * inside * exp(-dot(dp, dp) / (2.0 * rr * rr)));\n"
    "  }\n"
    "  return gl;\n"
    "}\n"
    "\n"
    "/* regular glass: one layer composited over a premultiplied stack. The full glass's\n"
    " * screen / mix / darken steps are each exactly \"over\" with white / a colour / black,\n"
    " * so the stack reads the same over any backdrop the compositor puts behind it. */\n"
    "void over(inout vec4 acc, vec3 c, float a) {\n"
    "  a = clamp(a, 0.0, 1.0);\n"
    "  acc = vec4(c * a, a) + acc * (1.0 - a);\n"
    "}\n"
    "\n"
    "void main() {\n"
    "  if (PATTERN > 0.5) { frag = pattern(); return; }\n"
    "  vec2 p = gl_FragCoord.xy;\n"
    "  vec4 a, e;\n"
    "  vec2 g;\n"
    "  float d = field(p, a, e, g);\n"
    "  float lens = a.x, tint = a.y, dim = a.z;\n"
    "  float energy = e.x, bez = e.y;\n"
    "  float shadow = SHADOW * lens;\n"
    "  float reach = 1.0 + (shadow > 0.0 ? 3.0 * SHADOW_R + abs(SHADOW_Y) : 0.0);\n"
    "  if (u_n == 0 || d > reach) { frag = vec4(0.0); return; }\n"
    "  float cov = clamp(0.5 - d, 0.0, 1.0);\n"
    "\n"
    "  /* outward normal of the merged shape */\n"
    "  vec2 o = length(g) > 1e-6 ? normalize(g) : vec2(0.0);\n"
    "  float u = max(-d, 0.0); /* px inside the edge */\n"
    "  float t = bez > 0.0 ? clamp(u / bez, 0.0, 1.0) : 1.0;\n"
    "\n"
    "  /* the highlight here, if any: clipped 1px inside the pill so it always nests */\n"
    "  float hd = 1e6;\n"
    "  int j = u_hn > 0 && d < 0.0 ? hl_nearest(p, hd) : -1;\n"
    "  hd = max(hd, d + u_scale);\n"
    "  float hlens = j >= 0 ? u_ha[j].z : 0.0;\n"
    "  float hbez = j >= 0 ? shape_bezel(u_hr[j].zw * u_scale * 0.5, HL_BEZEL) : 0.0;\n"
    "  float hthick = HL_THICK * hlens * lens;\n"
    "  bool in_hl = j >= 0 && hd < 0.5 && hthick > 0.0;\n"
    "\n"
    "  if (REFRACT < 0.5) {\n"
    "    /* regular glass: may sit over windows, so no wallpaper and no refraction. The\n"
    "     * compositor's blur is the backdrop; tint, dim, energy, press light, the nested\n"
    "     * highlight capsules, edge shade and the rim go over it as layers, each at its own\n"
    "     * strength (the rim is never scaled down by a thin body). */\n"
    "    vec4 acc = vec4(0.0);\n"
    "    over(acc, u_tint, tint * lens);\n"
    "    over(acc, vec3(0.0), dim * lens);\n"
    "    float ren = energy * lens;\n"
    "    float rcatch = 0.35 + 0.65 * (1.0 - smoothstep(0.0, max(bez, 1.0) * 1.6, u));\n"
    "    over(acc, energize(u_tint, rcatch), ENERGY * ren * rcatch);\n"
    "    if (GLOW > 0.0) over(acc, vec3(1.0), GLOW * glow_at(p) * lens);\n"
    "    /* platters: static nested glass (cards, tiles, today), the highlights' look without\n"
    "     * a state; any state highlight on an item inside one goes over it */\n"
    "    for (int k = 0; k < 24; k++) {\n"
    "      if (k >= u_hn) break;\n"
    "      if (u_hb[k].w < 0.5) continue;\n"
    "      vec2 pg;\n"
    "      float pd = max(sd_hl_g(p, k, pg), d + u_scale);\n"
    "      if (pd >= 0.5) continue;\n"
    "      float pc = clamp(0.5 - pd, 0.0, 1.0), pl = u_ha[k].z * lens, pu = max(-pd, 0.0);\n"
    "      float pbez = shape_bezel(u_hr[k].zw * u_scale * 0.5, HL_BEZEL);\n"
    "      float psh = pbez > 0.0 ? 1.0 - smoothstep(0.0, pbez, pu) : 0.0;\n"
    "      vec2 po = length(pg) > 1e-6 ? normalize(pg) : vec2(0.0);\n"
    "      float ps = HL_RIM * pl * rim_of(pu) * (0.25 + 0.75 * lobe_of(po));\n"
    "      over(acc, u_hb[k].rgb, u_ha[k].y * pl * pc);\n"
    "      over(acc, vec3(1.0), HL_LIFT * pl * pc);\n"
    "      over(acc, vec3(0.0), EDGE_SHADE * pl * psh * psh * pc);\n"
    "      over(acc, vec3(1.0), min(ps, 1.0) * pc);\n"
    "    }\n"
    "    if (j >= 0 && hd < 0.5) {\n"
    "      float hc = clamp(0.5 - hd, 0.0, 1.0);\n"
    "      float hl = hlens * lens, hen = u_ha[j].w * hl;\n"
    "      float hu = max(-hd, 0.0);\n"
    "      float hcatch = 0.35 + 0.65 * (1.0 - smoothstep(0.0, max(hbez, 1.0) * 1.6, hu));\n"
    "      float hsh = hbez > 0.0 ? 1.0 - smoothstep(0.0, hbez, hu) : 0.0;\n"
    "      vec2 hg;\n"
    "      sd_hl_g(p, j, hg);\n"
    "      vec2 ho = length(hg) > 1e-6 ? normalize(hg) : vec2(0.0);\n"
    "      float hs = HL_RIM * hl * (1.0 + ENERGY_RIM * hen) * rim_of(hu) * (0.25 + 0.75 * lobe_of(ho));\n"
    "      over(acc, u_hb[j].rgb, u_ha[j].y * hl * hc);\n"
    "      over(acc, vec3(1.0), HL_LIFT * hl * hc);\n"
    "      over(acc, energize(u_hb[j].rgb, hcatch), ENERGY * hen * hcatch * hc);\n"
    "      over(acc, vec3(0.0), EDGE_SHADE * hl * hsh * hsh * hc);\n"
    "      over(acc, vec3(1.0), min(hs, 1.0) * hc);\n"
    "    }\n"
    "    float rbz = bez > 0.0 ? 1.0 - smoothstep(0.0, bez, u) : 0.0;\n"
    "    over(acc, vec3(0.0), EDGE_SHADE * lens * rbz * rbz);\n"
    "    /* big panels: a wider rim, lit all round, so it reads at a normal viewing distance;\n"
    "     * grows with the short side from 60 to 360 logical px (pills and OSDs stay thin) */\n"
    "    float grow = RIM_GROW * clamp((min(u_rect[0].z, u_rect[0].w) - 60.0) / 300.0, 0.0, 1.0);\n"
    "    float ru = u / (1.0 + grow);\n"
    "    float rspec = SPECULAR * lens * (1.0 + ENERGY_RIM * ren) * rim_of(ru)\n"
    "                * ((0.15 + 0.2 * grow) + (0.85 - 0.2 * grow) * lobe_of(o));\n"
    "    over(acc, vec3(1.0), min(rspec, 1.0));\n"
    "    acc *= cov;\n"
    "    float rsh = 0.0;\n"
    "    if (shadow > 0.0) {\n"
    "      float ds = max(field_d(p - vec2(0.0, SHADOW_Y)), 0.0);\n"
    "      rsh = shadow * exp(-(ds * ds) / max(2.0 * SHADOW_R * SHADOW_R, 1e-3));\n"
    "    }\n"
    "    frag = acc + vec4(0.0, 0.0, 0.0, rsh) * (1.0 - acc.a);\n"
    "    return;\n"
    "  }\n"
    "\n"
    "  bool has_wall = u_wall_size.x > 0.0;\n"
    "  vec3 base = has_wall ? wall_at(p) : vec3(0.0);\n"
    "  vec3 col = base;\n"
    "  float thick = THICK * lens;\n"
    "  float frost = max(FROST, e.z) * lens;\n"
    "  if (has_wall && ((thick > 0.0 && t < 1.0) || in_hl)) {\n"
    "    vec2 dv = disp_at(p, thick, bez) + hl_disp(p, j, hthick, hbez);\n"
    "    /* where the displacement changes fast the rim compresses the backdrop and one\n"
    "     * bilinear tap aliases (jagged diagonals): average 4 rotated-grid subsamples,\n"
    "     * each refracted on its own. Only where the map varies (the outer few px of a\n"
    "     * bezel), so a near-identity mapping stays a single exact-centred tap. */\n"
    "    vec2 o1 = vec2(0.125, 0.375), o2 = vec2(-0.375, 0.125);\n"
    "    vec2 q0 = p + o1, q1 = p - o1;\n"
    "    vec2 d0 = disp_at(q0, thick, bez) + hl_disp(q0, j, hthick, hbez);\n"
    "    vec2 d1 = disp_at(q1, thick, bez) + hl_disp(q1, j, hthick, hbez);\n"
    "    float spread = max(length(d0 - d1), max(length(d0 - dv), length(d1 - dv)));\n"
    "    float w = smoothstep(0.05, 0.4, spread);\n"
    "    vec3 one = wall_disp(p, dv);\n"
    "    if (w > 0.0) {\n"
    "      vec2 q2 = p + o2, q3 = p - o2;\n"
    "      vec2 d2 = disp_at(q2, thick, bez) + hl_disp(q2, j, hthick, hbez);\n"
    "      vec2 d3 = disp_at(q3, thick, bez) + hl_disp(q3, j, hthick, hbez);\n"
    "      vec3 ss = 0.25 * (wall_disp(q0, d0) + wall_disp(q1, d1) + wall_disp(q2, d2) + wall_disp(q3, d3));\n"
    "      col = mix(one, ss, w);\n"
    "    } else {\n"
    "      col = one;\n"
    "    }\n"
    "    if (frost > 0.0) col = frosted(p + dv, frost);\n"
    "  } else if (has_wall && frost > 0.0) {\n"
    "    col = frosted(p, frost);\n"
    "  }\n"
    "\n"
    "  /* the glass takes on the backdrop's colour: saturation around its own luma */\n"
    "  if (has_wall && SAT != 1.0) {\n"
    "    float l = dot(col, vec3(0.2126, 0.7152, 0.0722));\n"
    "    col = clamp(mix(vec3(l), col, mix(1.0, SAT, lens)), 0.0, 1.0);\n"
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
    "  /* open state: the pill energizes: light caught in the glass, accent-tinted along the bezel\n"
    "   * and in the glass's own hue across the centre (accent over a complementary backdrop, salmon\n"
    "   * over teal, would mix to grey; a flat accent fill reads muddy over dark) */\n"
    "  float en = energy * lens;\n"
    "  float catch_ = 0.35 + 0.65 * (1.0 - smoothstep(0.0, max(bez, 1.0) * 1.6, u));\n"
    "  col = col + (1.0 - col) * energize(col, catch_) * (ENERGY * en * catch_);\n"
    "\n"
    "  /* press light: a soft brightening that spreads from the press point */\n"
    "  if (GLOW > 0.0) {\n"
    "    float gl = glow_at(p);\n"
    "    col = 1.0 - (1.0 - col) * (1.0 - GLOW * gl * lens); /* screen */\n"
    "  }\n"
    "\n"
    "  /* highlight: a nested glass capsule, tinted through the refracted backdrop, with its\n"
    "   * own inner shade and thin rim; it energizes like a pill when its popover is open */\n"
    "  if (j >= 0 && hd < 0.5) {\n"
    "    float hc = clamp(0.5 - hd, 0.0, 1.0);\n"
    "    float hl = hlens * lens, hen = u_ha[j].w * hl;\n"
    "    vec3 c2 = mix(col, u_hb[j].rgb, u_ha[j].y * hl);\n"
    "    float hcatch = 0.35 + 0.65 * (1.0 - smoothstep(0.0, max(hbez, 1.0) * 1.6, max(-hd, 0.0)));\n"
    "    c2 = c2 + (1.0 - c2) * (HL_LIFT * hl + energize(c2, hcatch) * (ENERGY * hen * hcatch));\n"
    "    float hu = max(-hd, 0.0);\n"
    "    float hsh = hbez > 0.0 ? 1.0 - smoothstep(0.0, hbez, hu) : 0.0;\n"
    "    c2 *= 1.0 - EDGE_SHADE * hl * hsh * hsh;\n"
    "    vec2 hg;\n"
    "    sd_hl_g(p, j, hg);\n"
    "    vec2 ho = length(hg) > 1e-6 ? normalize(hg) : vec2(0.0);\n"
    "    float hs = HL_RIM * hl * (1.0 + ENERGY_RIM * hen) * rim_of(hu) * (0.25 + 0.75 * lobe_of(ho));\n"
    "    c2 = c2 + (1.0 - c2) * min(hs, 1.0);\n"
    "    col = mix(col, c2, hc);\n"
    "  }\n"
    "\n"
    "  /* inner edge shading */\n"
    "  float bz = bez > 0.0 ? 1.0 - smoothstep(0.0, bez, u) : 0.0;\n"
    "  col *= 1.0 - EDGE_SHADE * lens * bz * bz;\n"
    "\n"
    "  /* specular: a thin crisp line along the perimeter. A lobe toward the light, a\n"
    "   * fainter counter-lobe on the far edge, and a faint floor so the whole outline\n"
    "   * reads; open pills get a brighter rim. */\n"
    "  float spec = SPECULAR * lens * (1.0 + ENERGY_RIM * en) * rim_of(u) * (0.15 + 0.85 * lobe_of(o));\n"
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

/* GLASS_TIME=1: time each draw on the GPU (GL_EXT_disjoint_timer_query) */
static gboolean gpu_timing(void) {
  static int on = -1;
  if (on < 0) on = g_getenv("GLASS_TIME") != NULL;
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
  glUniform4fv(self->u.p, N_VEC4, self->params);
  glUniform3fv(self->u.tint, 1, self->tint);
  glUniform3fv(self->u.accent, 1, self->accent);
  glUniform1i(self->u.hn, self->n_hl);
  glUniform4fv(self->u.hr, MAX_HL, &self->hr[0][0]);
  glUniform4fv(self->u.ha, MAX_HL, &self->ha[0][0]);
  glUniform4fv(self->u.hb, MAX_HL, &self->hb[0][0]);
  glActiveTexture(GL_TEXTURE0);
  glBindTexture(GL_TEXTURE_2D, self->wall_tex);
  glUniform1i(self->u.wall, 0);
  glBindVertexArray(self->vao);
  /* GLASS_TIME=1: the GPU's own time for the draw (timer query, read a frame later) */
  gboolean timed = gpu_timing() && self->query_ok;
  if (timed) {
    if (!self->query) glGenQueriesEXT(1, &self->query);
    else if (self->query_pending) {
      GLuint64 ns = 0;
      glGetQueryObjectui64vEXT(self->query, GL_QUERY_RESULT_EXT, &ns);
      self->gpu_us = (gint64)(ns / 1000);
    }
    glBeginQueryEXT(GL_TIME_ELAPSED_EXT, self->query);
  }
  glDrawArrays(GL_TRIANGLES, 0, 3);
  if (timed) {
    glEndQueryEXT(GL_TIME_ELAPSED_EXT);
    self->query_pending = TRUE;
  }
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
  self->u.accent = glGetUniformLocation(p, "u_accent");
  self->u.hn = glGetUniformLocation(p, "u_hn");
  self->u.hr = glGetUniformLocation(p, "u_hr");
  self->u.ha = glGetUniformLocation(p, "u_ha");
  self->u.hb = glGetUniformLocation(p, "u_hb");
  self->query_ok = epoxy_has_gl_extension("GL_EXT_disjoint_timer_query") ||
                   epoxy_has_gl_extension("GL_ARB_timer_query");
  if (gpu_timing() && !self->query_ok) g_warning("GlassArea: GLASS_TIME set but no timer queries");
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
    if (self->query) glDeleteQueriesEXT(1, &self->query);
    self->query = 0;
    self->query_pending = FALSE;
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
    case PROP_GPU_US: g_value_set_int64(value, self->gpu_us); break;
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
  /**
   * GlassArea:gpu-us:
   *
   * The GPU time of a recent frame's draw in microseconds (a timer query, read
   * one frame later), only when the GLASS_TIME environment variable is set (else 0).
   */
  props[PROP_GPU_US] = g_param_spec_int64("gpu-us", NULL, NULL, 0, G_MAXINT64, 0,
                                          G_PARAM_READABLE | G_PARAM_STATIC_STRINGS);
  g_object_class_install_properties(oc, N_PROPS, props);
}

static void glass_area_init(GlassArea *self) {
  /* neutral defaults: no optics until JS sends its config */
  self->params[2] = 1.5f;  /* ior */
  self->params[12] = 2.0f; /* squircle */
  self->params[20] = 1.0f; /* saturation */
  self->params[28] = 1.0f; /* refract: full glass, as the bar has always been */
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

/* sRGB byte -> linear, a table: the measures run over whole pills */
static const float *linear_lut(void) {
  static float lut[256];
  static gsize init = 0;
  if (g_once_init_enter(&init)) {
    for (int i = 0; i < 256; i++) lut[i] = srgb_to_linear(i / 255.f);
    g_once_init_leave(&init, 1);
  }
  return lut;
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
  const float *lut = linear_lut();
  for (int yy = y0; yy < y1; yy++) {
    const guint8 *row = px + ((gsize)yy * self->wall_w + x0) * 4;
    for (int xx = x0; xx < x1; xx++, row += 4) {
      double l = 0.2126 * lut[row[0]] + 0.7152 * lut[row[1]] + 0.0722 * lut[row[2]];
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
  const float *lut = linear_lut();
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
 * glass_area_set_shape_extra:
 * @self: a #GlassArea
 * @index: shape index (0..7)
 * @frost: backdrop blur radius for this shape, logical px (the preset's frost is the floor)
 * @energy: open state 0..1: accent brightening and a brighter rim
 */
void glass_area_set_shape_extra(GlassArea *self, int index, double frost, double energy) {
  if (index < 0 || index >= MAX_SHAPES) return;
  float v[2] = {(float)frost, (float)energy};
  if (set_floats(&self->sc[index][0], v, 2) && index < self->n_shapes) invalidate(self);
}

/**
 * glass_area_set_highlight_count:
 * @self: a #GlassArea
 * @n: number of highlights in use (0..24)
 */
void glass_area_set_highlight_count(GlassArea *self, int n) {
  n = CLAMP(n, 0, MAX_HL);
  if (n == self->n_hl) return;
  self->n_hl = n;
  invalidate(self);
}

/**
 * glass_area_set_highlight:
 * @self: a #GlassArea
 * @index: highlight index (0..23)
 * @x: logical x, relative to the area
 * @y: logical y
 * @width: logical width
 * @height: logical height
 * @radius: corner radius, logical px (clamped to half the short side)
 * @alpha: how strongly its colour tints the glass 0..1
 * @lens: strength 0..1 (ramps it in and out; 0 = invisible)
 * @energy: open state 0..1
 * @r: tint colour red 0..1 (sRGB)
 * @g: green
 * @b: blue
 *
 * A highlight is a capsule nested inside a pill (it is clipped 1px inside the
 * pills' union): an active, hover or open state drawn as glass.
 */
void glass_area_set_highlight(GlassArea *self, int index, double x, double y, double width, double height,
                              double radius, double alpha, double lens, double energy, double r, double g,
                              double b) {
  if (index < 0 || index >= MAX_HL) return;
  float vr[4] = {(float)x, (float)y, (float)width, (float)height};
  float va[4] = {(float)radius, (float)alpha, (float)lens, (float)energy};
  float vb[4] = {(float)r, (float)g, (float)b, self->hb[index][3]};
  gboolean changed = set_floats(self->hr[index], vr, 4);
  changed |= set_floats(self->ha[index], va, 4);
  changed |= set_floats(self->hb[index], vb, 4);
  if (changed && index < self->n_hl) invalidate(self);
}

/**
 * glass_area_set_highlight_platter:
 * @self: a #GlassArea
 * @index: highlight index (0..23)
 * @platter: %TRUE: static nested glass (a card, a tile), drawn under the state highlights
 *
 * Regular glass only. Keeps its value across glass_area_set_highlight().
 */
void glass_area_set_highlight_platter(GlassArea *self, int index, gboolean platter) {
  if (index < 0 || index >= MAX_HL) return;
  float v = platter ? 1.f : 0.f;
  if (set_floats(&self->hb[index][3], &v, 1) && index < self->n_hl) invalidate(self);
}

/**
 * glass_area_set_accent_color:
 * @self: a #GlassArea
 * @r: red 0..1 (sRGB)
 * @g: green 0..1
 * @b: blue 0..1
 *
 * The theme accent: open pills brighten toward it.
 */
void glass_area_set_accent_color(GlassArea *self, double r, double g, double b) {
  float v[3] = {(float)r, (float)g, (float)b};
  if (set_floats(self->accent, v, 3)) invalidate(self);
}

/**
 * glass_area_set_param:
 * @self: a #GlassArea
 * @name: tunable name (bezel, thickness, ior, specular, light-angle, rim-width,
 *   merge, shadow, shadow-radius, shadow-y, edge-shade, chroma, squircle,
 *   squish, secondary, pattern, profile, frost, glow, glow-radius, saturation,
 *   round-bezel, hl-bezel, hl-thickness, hl-rim, hl-lift, energy, energy-rim, refract)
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
