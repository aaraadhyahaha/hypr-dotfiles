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

export type TintSpec = { contrast: number; base: number; max: number; maxDim?: number }

// The least tint that brings text (luminance `text`) to `spec.contrast` against a backdrop of
// luminance `back` when the tint colour (luminance `tint`) is mixed in. "clear" pills keep the
// tint at base and dim the backdrop instead (multiplicative), up to maxDim.
// Mixing is modelled in linear light, which is what the eye compares.
export function adaptiveTint(back: number, text: number, tint: number, spec: TintSpec, clear: boolean) {
  const mixed = (a: number) => back * (1 - a) + tint * a
  const ok = (y: number) => contrast(text, y) >= spec.contrast
  if (clear) {
    const a = spec.base
    let dim = 0
    const maxDim = spec.maxDim ?? 0
    // dimming only ever helps light text; for dark text over a dark backdrop it can't
    if (!ok(mixed(a)) && text > mixed(a)) {
      const want = (text + 0.05) / spec.contrast - 0.05 // the brightest backdrop that still passes
      dim = Math.min(maxDim, Math.max(0, 1 - want / Math.max(mixed(a), 1e-6)))
    }
    return { tint: a, dim }
  }
  if (ok(mixed(spec.base))) return { tint: spec.base, dim: 0 }
  // contrast is monotonic in a between `back` and `tint`, so bisect
  let lo = spec.base, hi = spec.max
  if (!ok(mixed(hi))) return { tint: hi, dim: 0 }
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2
    ok(mixed(mid)) ? (hi = mid) : (lo = mid)
  }
  return { tint: hi, dim: 0 }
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
