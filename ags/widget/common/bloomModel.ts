// Bloom's pure logic (core.bloom): which fixed tone an image reads as, and the battery tank's fill.
// bloom.ts samples pixels and calls these; bloomModel.test.ts covers them.

export const TONES = ["blue", "violet", "slate", "amber", "coral", "green", "orange"] as const
export type Tone = (typeof TONES)[number]

// hue in degrees of each chromatic tone (_tokens.scss $bloom-*); slate is the "no colour" answer
const HUES: [Tone, number][] = [
  ["coral", 6],
  ["orange", 24],
  ["amber", 39],
  ["green", 137],
  ["blue", 215],
  ["violet", 253],
]

const SATURATED = 0.25 // HSV saturation a pixel needs to vote
const DARK = 40 // brightest channel below this: too dark to have a colour
const COLOURFUL = 0.12 // share of the visible ink that must be saturated, else slate

const hueGap = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

export const nearestTone = (hue: number): Tone =>
  HUES.reduce((best, cur) => (hueGap(hue, cur[1]) < hueGap(hue, best[1]) ? cur : best))[0]

// RGB 0–255 → [hue 0–360, saturation 0–1, value 0–255]
export function hsv(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  if (max === 0 || d === 0) return [0, 0, max]
  let h = max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  h = (h * 60 + 360) % 360
  return [h, d / max, max]
}

// Packed RGBA bytes → the tone they read as: every saturated, visible pixel votes for its nearest
// tone (weighted by saturation and alpha) and the most votes win. Hardly any colour → slate.
export function toneFromPixels(rgba: ArrayLike<number>): Tone {
  const votes = new Map<Tone, number>()
  let ink = 0
  let coloured = 0
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const a = rgba[i + 3] / 255
    if (a < 0.1) continue
    ink += a
    const [h, s, v] = hsv(rgba[i], rgba[i + 1], rgba[i + 2])
    if (s < SATURATED || v < DARK) continue
    const w = a * s
    coloured += w
    const t = nearestTone(h)
    votes.set(t, (votes.get(t) ?? 0) + w)
  }
  if (ink === 0 || coloured / ink < COLOURFUL) return "slate"
  let best: Tone = "slate"
  let most = 0
  for (const [t, n] of votes) if (n > most) [best, most] = [t, n]
  return best
}

// px of a `height` tank filled at `percent` (clamped 0–100, rounded to whole px)
export const tankHeight = (percent: number, height: number) =>
  Math.round((Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0)) / 100) * height)
