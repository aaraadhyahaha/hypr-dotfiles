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
  contrast: number // dark content's target contrast against the glass over the mean backdrop
  worst: number // and against the glass over the backdrop's worst tenth; light content's target on the mean
  lightWorst: number // light content's floor over the backdrop's brightest tenth, before the glass dims
  flip: number // glass luminance from which the content turns dark
  base: number // the glass tint (a light lift) every pill gets
  max: number // the most tint dark content may add over a mid backdrop
  maxDim: number // the most dimming light content may add over a bright backdrop
  inkLight: number // luminance of the light content colour
  inkDark: number // luminance of the dark content colour
  tint: number // luminance of the tint colour (light glass: white)
}

// Light glass, adaptive content (Liquid Glass): the glass stays a light lift and the CONTENT
// flips: dark ink over bright backdrops, light ink over dark ones, whichever reads better.
// The ink is light until the glass over the mean luminance `back` reaches `flip`. That is well
// above where WCAG's ratio would turn it dark (about 0.2): the ratio overrates dark ink on
// saturated blues and violets, where white reads far better. Dark ink needs `contrast` on the
// mean and `worst` on the backdrop's darkest tenth (`dark`); light ink, bold in the bar, needs
// `worst` on the mean and only `lightWorst` on the brightest tenth (`bright`): a dimming layer
// covers the whole pill, so one bright end must not turn it smoky. If short, the glass helps a
// little: more of the light tint behind dark ink (up to max), or dimming behind light ink (up to
// maxDim).
// Mixing is modelled in linear light, which is what the eye compares.
export function lightGlass(
  back: number, s: GlassSpec, dark = back, bright = back,
): { ink: "light" | "dark"; tint: number; dim: number } {
  const mixedAt = (y: number, a: number) => y * (1 - a) + s.tint * a
  const y0 = mixedAt(back, s.base)
  const ink = y0 < s.flip ? "light" : "dark"
  if (ink === "light") {
    // the brightest glass light ink still passes on: dim the glass down to it
    const need = (y: number, c: number) =>
      Math.max(0, 1 - ((s.inkLight + 0.05) / c - 0.05) / Math.max(mixedAt(y, s.base), 1e-6))
    const dim = Math.max(need(back, s.worst), need(Math.max(bright, back), s.lightWorst))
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

// Neighbouring pills of one row (equal y and height) closer than `merge` fuse: the smooth union
// would otherwise pinch a neck between them. Each group is one rect (the union, gap included)
// with its members' indices, left to right; groups come in order of their leftmost member.
// `solo[i]`: that rect never joins (it is mid split/merge and must flow on its own).
export function joinShapes(rects: Rect[], merge: number, solo: boolean[] = [], eps = 0.5): { rect: Rect; members: number[] }[] {
  const order = rects.map((_, i) => i).sort((a, b) => rects[a].x - rects[b].x || a - b)
  const groups: { rect: Rect; members: number[] }[] = []
  for (const i of order) {
    const r = rects[i]
    const g = groups[groups.length - 1]
    const last = g && g.members[g.members.length - 1]
    if (g && !solo[i] && !solo[last] && Math.abs(rects[last].y - r.y) < eps && Math.abs(rects[last].h - r.h) < eps
      && r.x - (g.rect.x + g.rect.w) < merge) {
      const x1 = Math.max(g.rect.x + g.rect.w, r.x + r.w)
      g.rect = { x: g.rect.x, y: g.rect.y, w: x1 - g.rect.x, h: g.rect.h }
      g.members.push(i)
    } else groups.push({ rect: { ...r }, members: [i] })
  }
  return groups.sort((a, b) => Math.min(...a.members) - Math.min(...b.members))
}

// Remaining wait before the glass may sample a wallpaper whose transition started `age` ms ago.
export const settleDelay = (age: number, transition: number, margin: number) => Math.max(0, transition + margin - age)

// ---- highlights (active / hover / open states drawn as nested glass) ----

// Where a highlight sits inside its pill. `button` is the item's bounds; `pill` its pill's rect.
// Items get a capsule `inset` px inside the pill, concentric with it, at least round (so an icon
// button is a circle, a lens); the active workspace pip is the pip itself, grown by `grow` px.
export function highlightRect(kind: "item" | "pip", button: Rect, pill: Rect, inset: number, grow: number): Rect {
  if (kind === "pip")
    return { x: button.x - grow, y: button.y - grow, w: button.w + 2 * grow, h: button.h + 2 * grow }
  // a button may reach past its pill to the screen's edge: that part is only for the pointer
  const x0 = Math.max(button.x, pill.x), x1 = Math.min(button.x + button.w, pill.x + pill.w)
  const h = Math.max(0, pill.h - 2 * inset)
  const w = Math.max(x1 - x0, h)
  const lo = pill.x + inset, hi = pill.x + pill.w - inset
  const x = Math.min(Math.max((x0 + x1) / 2 - w / 2, lo), Math.max(lo, hi - w))
  return { x, y: pill.y + inset, w: Math.min(w, hi - lo), h }
}

// Content on an accent highlight: the ink that reads better against the highlight (its colour
// `color` at `alpha` over the backdrop `back`, linear light); if that still falls short of
// `need`, more of the colour (up to `max`) until it passes.
export function highlightInk(
  back: number, color: number, alpha: number, ink: { light: number; dark: number }, need: number, max = 0.95,
): { ink: "light" | "dark"; alpha: number } {
  const at = (a: number) => back * (1 - a) + color * a
  const pick = (a: number) => (contrast(ink.light, at(a)) >= contrast(ink.dark, at(a)) ? "light" : "dark")
  const best = (a: number) => Math.max(contrast(ink.light, at(a)), contrast(ink.dark, at(a)))
  if (best(alpha) >= need || best(max) <= best(alpha)) return { ink: pick(alpha), alpha }
  let lo = alpha, hi = max
  if (best(hi) < need) return { ink: pick(hi), alpha: hi }
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2
    best(mid) >= need ? (hi = mid) : (lo = mid)
  }
  return { ink: pick(hi), alpha: hi }
}

// A droplet moving between items: its leading edge (toward the target) springs with `lead` ms,
// the trailing edge with `trail` ms, so it stretches on the way and gathers up on arrival.
// Both critically damped: no bounce. Edges are x0/x1 (left/right), y0/y1 (top/bottom).
export type Edges = { x0: Spring; x1: Spring; y0: Spring; y1: Spring }
export const edgesOf = (r: Rect): Edges => ({
  x0: { x: r.x, v: 0 }, x1: { x: r.x + r.w, v: 0 }, y0: { x: r.y, v: 0 }, y1: { x: r.y + r.h, v: 0 },
})
export const rectOfEdges = (e: Edges): Rect => ({ x: e.x0.x, y: e.y0.x, w: e.x1.x - e.x0.x, h: e.y1.x - e.y0.x })
export function stepDroplet(e: Edges, r: Rect, dtMs: number, lead: number, trail: number): { edges: Edges; moving: boolean } {
  const tx0 = r.x, tx1 = r.x + r.w, ty0 = r.y, ty1 = r.y + r.h
  const right = (tx0 + tx1) / 2 >= (e.x0.x + e.x1.x) / 2
  const go = (s: Spring, t: number, resp: number) => (atRest(s, t) ? { x: t, v: 0 } : stepSpring(s, t, dtMs, resp, 1))
  const edges = {
    x0: go(e.x0, tx0, right ? trail : lead),
    x1: go(e.x1, tx1, right ? lead : trail),
    y0: go(e.y0, ty0, trail),
    y1: go(e.y1, ty1, trail),
  }
  const moving = !(edges.x0.x === tx0 && edges.x1.x === tx1 && edges.y0.x === ty0 && edges.y1.x === ty1)
  return { edges, moving }
}

// While stretched past its resting width the droplet thins (it keeps roughly its area), never
// below `min` of its height; returns the rect to draw.
export function dropletShape(r: Rect, restW: number, min = 0.7): Rect {
  const k = r.w > restW && restW > 0 ? Math.max(min, Math.sqrt(restW / r.w)) : 1
  const h = r.h * k
  return { x: r.x, y: r.y + (r.h - h) / 2, w: r.w, h }
}

// ---- glass surfaces (GlassSurface: popovers, panels, cards) ----

// The shader takes `max` shapes. Past that, the ones `keep` rejects go first; order stays.
export function capShapes<T>(shapes: T[], max: number, keep: (s: T) => boolean): T[] {
  if (shapes.length <= max) return shapes
  const kept = new Set([...shapes.filter(keep), ...shapes.filter((s) => !keep(s))].slice(0, max))
  return shapes.filter((s) => kept.has(s))
}

// A highlight on a surface is the item's own bounds (rows, tiles, buttons), kept `inset` px
// inside the surface so it always nests. The bar's items use highlightRect instead (capsules
// spanning the pill's height).
export function surfaceHighlightRect(button: Rect, pill: Rect, inset: number): Rect {
  const x0 = Math.max(button.x, pill.x + inset), y0 = Math.max(button.y, pill.y + inset)
  const x1 = Math.min(button.x + button.w, pill.x + pill.w - inset), y1 = Math.min(button.y + button.h, pill.y + pill.h - inset)
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) }
}

// Press squish of one control on a surface (its highlight), the shader's shape squish in JS:
// width +s·press, height -s·press about the centre. The surface itself never squishes
// (GlassSurface: only controls react to a press), so the grown width stays inside `bounds`.
export function squishRect(r: Rect, press: number, s: number, bounds?: Rect): Rect {
  const w = r.w * (1 + s * press), h = r.h * (1 - s * press)
  let x = r.x + (r.w - w) / 2
  const y = r.y + (r.h - h) / 2
  if (!bounds) return { x, y, w, h }
  const x0 = Math.max(x, Math.min(r.x, bounds.x)), x1 = Math.min(x + w, Math.max(r.x + r.w, bounds.x + bounds.w))
  x = x0
  return { x, y, w: Math.max(0, x1 - x0), h }
}

// Corner radius of a shape nested `inset` px inside one of radius `outer`: concentric with it,
// and never more than a capsule (half its short side).
export const nestedRadius = (outer: number, inset: number, r: Rect) =>
  Math.max(0, Math.min(outer - inset, Math.min(r.w, r.h) / 2))

// Which highlight an item on a surface asks for, from its state. Accent for toggles that are
// on; the content's ink for an open menu, a selected row, hover. Press adds to whichever.
export type ItemFlags = { on: boolean; open: boolean; selected: boolean; hover: boolean; pressed: boolean }
export type HighlightAlphas = { on: number; open: number; hover: number; press: number; selected: number }
export function itemHighlight(f: ItemFlags, H: HighlightAlphas): { kind: "on" | "open" | "selected" | "hover"; accent: boolean; alpha: number } | null {
  const press = f.pressed ? H.press : 0
  if (f.on) return { kind: "on", accent: true, alpha: H.on + press }
  if (f.open) return { kind: "open", accent: false, alpha: H.open + press }
  if (f.selected) return { kind: "selected", accent: false, alpha: H.selected + press }
  if (f.hover || f.pressed) return { kind: "hover", accent: false, alpha: H.hover + press }
  return null
}

// Regular glass sits over windows: what's behind is unknown (the compositor's blur of any
// window), so it is never heavier than the material it replaces: the old glass-off fill
// (`fill`: its colour's sRGB-encoded grey v at alpha a, `$glass-panel`). GTK and Hyprland blend
// encoded values, so the match is in encoded space: the shader's stack is a white lift then a
// black dim, (V(1-t) + t)(1-d), and matching V(1-a) + v·a for every backdrop V gives
// (1-t)(1-d) = 1-a and t(1-d) = v·a. The ink is picked from a hint (the wallpaper under it).
export type Fill = { v: number; a: number }
export const encode = (y: number) => (y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055)
export function regularGlass(hint: number, fill: Fill, ink: { light: number; dark: number }): { ink: "light" | "dark"; tint: number; dim: number } {
  const keep = 1 - fill.a + fill.v * fill.a // 1 - d
  const tint = keep > 0 ? (fill.v * fill.a) / keep : 0
  const over = lin(encode(hint) * (1 - fill.a) + fill.v * fill.a)
  return { ink: contrast(ink.light, over) >= contrast(ink.dark, over) ? "light" : "dark", tint, dim: 1 - keep }
}
