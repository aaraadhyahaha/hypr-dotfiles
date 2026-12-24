import { test } from "node:test"
import assert from "node:assert/strict"
import { glyphMask, inkBox } from "./trayGlyphModel.ts"

const N = 40
type Px = [number, number, number, number]
const image = (at: (x: number, y: number) => Px) => Uint8Array.from({ length: N * N * 4 }, (_, i) => at((i >> 2) % N, Math.floor((i >> 2) / N))[i & 3])
const inside = (x: number, y: number, a: number, b: number) => x >= a && x < b && y >= a && y < b
const at = (m: Uint8Array, x: number, y: number) => m[y * N + x]
const NONE: Px = [0, 0, 0, 0]

test("a free-standing shape is its silhouette, whatever its colours", () => {
  const m = glyphMask(image((x, y) => ((x + y) % 40 < 14 ? [220, 40, x * 6, 255] : NONE)), N)!
  assert.equal(at(m, 3, 3), 255)
  assert.equal(at(m, 20, 10), 0)
})

test("a light drawing on a dark tile keeps the drawing, not the tile or its rim", () => {
  const m = glyphMask(image((x, y) => (inside(x, y, 14, 26) ? [250, 250, 250, 255] : x < 2 ? [120, 120, 120, 255] : [40, 40, 44, 255])), N)!
  assert.equal(at(m, 20, 20), 255)
  assert.equal(at(m, 8, 8), 0)
  assert.equal(at(m, 0, 20), 0)
})

test("a dark drawing on a bright tile becomes ink too", () => {
  const m = glyphMask(image((x, y) => (inside(x, y, 15, 25) ? [10, 10, 10, 255] : [90, 200, 250, 255])), N)!
  assert.equal(at(m, 20, 20), 255)
  assert.equal(at(m, 8, 8), 0)
})

test("a plain square and an empty image have no glyph", () => {
  assert.equal(glyphMask(image(() => [40, 40, 44, 255]), N), null)
  assert.equal(glyphMask(image(() => NONE), N), null)
})

test("inkBox bounds what shows", () => {
  const a = new Uint8Array(N * N)
  a[5 * N + 7] = 255
  a[9 * N + 12] = 255
  assert.deepEqual(inkBox(a, N), { x: 7, y: 5, w: 6, h: 5 })
})
