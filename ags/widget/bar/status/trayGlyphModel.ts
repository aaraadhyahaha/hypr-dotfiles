// Any app's tray icon as a one-colour glyph (bar.tray). Pure (no GTK) so it can be unit tested.
// Images are RGBA8 rows, `n` by `n`; a glyph is one alpha value per pixel.

import { clamp01 } from "../../../service/values.ts"

const TILE = 0.72 // an icon that fills this much of its own box is a tile with a drawing on it
const RIM = 0.1 // a tile's edge, where its border and highlight are
const LOW = 0.3, HIGH = 0.62 // how unlike the tile a pixel is (1: the most unlike) before it counts, and counts in full
const INK_MIN = 0.02, INK_MAX = 0.62 // less isn't a drawing, more is a blob

export type Box = { x: number; y: number; w: number; h: number }

const smooth = (v: number) => {
  const t = clamp01((v - LOW) / (HIGH - LOW))
  return t * t * (3 - 2 * t)
}

/** The box around everything that shows; null when nothing does. */
export function inkBox(a: ArrayLike<number>, n: number, least = 24): Box | null {
  let x0 = n, y0 = n, x1 = -1, y1 = -1
  for (let i = 0; i < n * n; i++) {
    if (a[i] < least) continue
    const x = i % n, y = (i - x) / n
    x0 = Math.min(x0, x), x1 = Math.max(x1, x), y0 = Math.min(y0, y), y1 = Math.max(y1, y)
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

const share = (a: ArrayLike<number>, n: number, b: Box) => {
  let sum = 0
  for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) sum += a[y * n + x]
  return sum / (255 * b.w * b.h)
}

/**
 * The glyph in an icon. A free-standing shape is its own silhouette; on a filled tile it is what stands out
 * from the tile's colour. null: no clear drawing (a photo, a plain square), so the caller greys the icon instead.
 */
export function glyphMask(px: ArrayLike<number>, n: number): Uint8Array | null {
  const alpha = Uint8Array.from({ length: n * n }, (_, i) => px[i * 4 + 3])
  const box = inkBox(alpha, n)
  if (!box) return null
  if (share(alpha, n, box) < TILE) return alpha

  // the tile's colour: the commonest one, a shade or two apart counting as the same
  const rim = Math.round(Math.max(box.w, box.h) * RIM)
  const inside: number[] = []
  for (let y = box.y + rim; y < box.y + box.h - rim; y++)
    for (let x = box.x + rim; x < box.x + box.w - rim; x++) if (alpha[y * n + x] > 200) inside.push(y * n + x)
  const bins = new Map<number, number[]>()
  for (const i of inside) {
    const key = ((px[i * 4] >> 5) << 6) | ((px[i * 4 + 1] >> 5) << 3) | (px[i * 4 + 2] >> 5)
    bins.get(key)?.push(i) ?? bins.set(key, [i])
  }
  const most = [...bins.values()].sort((a, b) => b.length - a.length)[0]
  if (!most) return null
  const mean = [0, 1, 2].map((c) => most.reduce((s, i) => s + px[i * 4 + c], 0) / most.length)
  const unlike = (i: number) => Math.hypot(px[i * 4] - mean[0], px[i * 4 + 1] - mean[1], px[i * 4 + 2] - mean[2])
  const far = inside.reduce((m, i) => Math.max(m, unlike(i)), 0)
  if (far < 60) return null

  const mask = new Uint8Array(n * n)
  for (const i of inside) mask[i] = Math.round(smooth(unlike(i) / far) * alpha[i])
  const ink = mask.reduce((s, v) => s + v, 0) / (255 * inside.length)
  return ink >= INK_MIN && ink <= INK_MAX ? mask : null
}
