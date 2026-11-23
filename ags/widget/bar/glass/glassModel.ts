// Pure logic for the bar's Liquid Glass (bar.glass): awww output/cache parsing, the
// adaptive tint, springs and the lens ramp. No GI imports, so node --test can run it.

export type AwwwOutput = { name: string; width: number; height: number; scale: number; image: string | null }

// `awww query`: "eDP-1: 1600x900, scale: 1.2, currently displaying: image: /path/to.jpg"
export function parseAwwwQuery(text: string): AwwwOutput[] {
  const out: AwwwOutput[] = []
  for (const line of text.split("\n")) {
    const m = /^:?\s*([^:\s]+): (\d+)x(\d+), scale: ([\d.]+), currently displaying: (.*)$/.exec(line.trim())
    if (!m) continue
    const img = /^image: (.+)$/.exec(m[5])
    out.push({ name: m[1], width: +m[2], height: +m[3], scale: +m[4], image: img ? img[1] : null })
  }
  return out
}

// awww's real_dim (common/src/ipc/types.rs Scale::mul_dim): fractional scales are in 120ths
export function physicalDim(width: number, height: number, scale: number): [number, number] {
  if (Number.isInteger(scale)) return [width * scale, height * scale]
  const f = Math.round(scale * 120)
  return [Math.floor((width * f + 60) / 120), Math.floor((height * f + 60) / 120)]
}

export type AwwwCache = { resize: string; gravity: string; filter: string; image: string }

// ~/.cache/awww/<version>/<output>: entries "namespace\0resize[:gravity]\0filter\0path", \0-joined.
// Returns the default ("") namespace's entry.
export function parseAwwwCache(data: string, namespace = ""): AwwwCache | null {
  const parts = data.split("\0")
  for (let i = 0; i + 3 < parts.length; i += 4) {
    if (parts[i] !== namespace) continue
    const [resize, gravity = "center"] = parts[i + 1].split(":")
    return { resize, gravity, filter: parts[i + 2], image: parts[i + 3] }
  }
  return null
}

// ---- colour ----

export type RGB = { r: number; g: number; b: number } // sRGB 0..1

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
export const luminance = ({ r, g, b }: RGB) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
export const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)

export type GlassSpec = {
  contrast: number // the content's target contrast against the glass over the mean backdrop
  worst: number // and against the glass over the backdrop's worst tenth (busy wallpapers)
  base: number // the glass tint (a light lift) every pill gets
  max: number // the most tint dark content may add over a mid backdrop
  maxDim: number // the most dimming light content may add over a bright backdrop
  inkLight: number // luminance of the light content colour
  inkDark: number // luminance of the dark content colour
  tint: number // luminance of the tint colour (light glass: white)
}

// Light glass, adaptive content (Liquid Glass): the glass stays a light lift and the CONTENT
// flips: dark ink over bright backdrops, light ink over dark ones, whichever reads better.
// The ink is picked from the mean luminance `back`. If it falls short of `contrast` there, or
// of `worst` against the worst part of the backdrop (`dark`: its darkest tenth, for dark ink;
// `bright`: its brightest, for light ink), the glass helps a little: more of the light tint
// behind dark ink (up to max), or a dimming layer behind light ink (up to maxDim).
// Mixing is modelled in linear light, which is what the eye compares.
export function lightGlass(
  back: number, s: GlassSpec, dark = back, bright = back,
): { ink: "light" | "dark"; tint: number; dim: number } {
  const mixedAt = (y: number, a: number) => y * (1 - a) + s.tint * a
  const y0 = mixedAt(back, s.base)
  const ink = contrast(s.inkLight, y0) >= contrast(s.inkDark, y0) ? "light" : "dark"
  if (ink === "light") {
    // the brightest glass light ink still passes on: dim the glass down to it
    const ceil = (c: number) => (s.inkLight + 0.05) / c - 0.05
    const need = (y: number, c: number) => Math.max(0, 1 - ceil(c) / Math.max(mixedAt(y, s.base), 1e-6))
    const dim = Math.max(need(back, s.contrast), need(Math.max(bright, back), s.worst))
    return { ink, tint: s.base, dim: Math.min(s.maxDim, dim) }
  }
  const ok = (a: number) =>
    contrast(s.inkDark, mixedAt(back, a)) >= s.contrast && contrast(s.inkDark, mixedAt(Math.min(dark, back), a)) >= s.worst
  if (ok(s.base) || s.tint <= Math.min(dark, back)) return { ink, tint: s.base, dim: 0 }
  if (!ok(s.max)) return { ink, tint: s.max, dim: 0 }
  // contrast grows with a (the light tint brightens the glass behind dark ink), so bisect
  let lo = s.base, hi = s.max
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2
    ok(mid) ? (hi = mid) : (lo = mid)
  }
  return { ink, tint: hi, dim: 0 }
}

// Busy backdrops (stripes, surf, text) get frosted so the content on the glass stays readable;
// smooth ones (gradients, silk) keep a sharp lens. `detail` is glass_area_measure_detail's mean
// neighbour difference. Returns the frost radius (logical px) and how far it evens the backdrop
// out (0..1), which pulls its darkest/brightest parts toward the mean for lightGlass.
export type BusySpec = { from: number; to: number; frost: number }
export function busyFrost(detail: number, s: BusySpec): { frost: number; evens: number } {
  if (!(detail > s.from)) return { frost: 0, evens: 0 }
  const k = Math.min(1, (detail - s.from) / Math.max(s.to - s.from, 1e-6))
  const e = k * k * (3 - 2 * k) // smoothstep: no step where a wallpaper crosses `from`
  return { frost: s.frost * e, evens: 0.75 * e }
}

// ---- motion ----

export type Spring = { x: number; v: number }

// one step of a damped spring toward `target`; period = `response` ms, zeta = damping ratio.
// Sub-stepped so a long frame (dropped frames, a hidden window) can't blow it up.
export function stepSpring(s: Spring, target: number, dtMs: number, response: number, zeta: number): Spring {
  const w = (2 * Math.PI) / Math.max(response / 1000, 1e-3)
  let { x, v } = s
  let left = Math.min(dtMs, 100) / 1000
  while (left > 0) {
    const h = Math.min(left, 1 / 240)
    v += (-w * w * (x - target) - 2 * zeta * w * v) * h
    x += v * h
    left -= h
  }
  return { x, v }
}

// settled: within a hundredth of a pixel/unit and nearly still
export const atRest = (s: Spring, target: number, eps = 0.01) => Math.abs(s.x - target) < eps && Math.abs(s.v) < eps * 10

export type Rect = { x: number; y: number; w: number; h: number }
export const sameRect = (a: Rect, b: Rect, eps = 0.01) =>
  Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps && Math.abs(a.w - b.w) < eps && Math.abs(a.h - b.h) < eps

// Remaining wait before the glass may sample a wallpaper whose transition started `age` ms ago.
export const settleDelay = (age: number, transition: number, margin: number) => Math.max(0, transition + margin - age)
