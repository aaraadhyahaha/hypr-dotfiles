import { test } from "node:test"
import assert from "node:assert/strict"
import { columnMeans, gridLuminance, parseGlwHeader, SAFE_ALPHA, shadeAlpha, whiteContrast, type Rgb } from "./shadeModel.ts"

test("a dark wallpaper needs no shade", () => {
  assert.equal(shadeAlpha([[0, 0, 0], [68, 21, 60]]), 0)
})

test("the alpha is the thinnest that reads 4.5:1 on the worst column", () => {
  const cols: Rgb[] = [[46, 67, 201], [176, 215, 159], [59, 26, 157]]
  const a = shadeAlpha(cols)
  assert.ok(cols.every((c) => whiteContrast(c, a) >= 4.5))
  assert.ok(cols.some((c) => whiteContrast(c, a - 0.02) < 4.5))
})

test("the safe default reads on white, and so on everything", () => {
  assert.ok(whiteContrast([255, 255, 255], SAFE_ALPHA) >= 4.5)
  assert.ok(SAFE_ALPHA < 0.6)
})

test("reads the header, also from a view into a larger buffer", () => {
  const raw = new Uint8Array(16)
  raw.set([0x47, 0x4c, 0x57, 0x31, 0x80, 7, 0, 0, 0x38, 4, 0, 0], 4)
  assert.deepEqual(parseGlwHeader(raw.subarray(4)), { width: 1920, height: 1080 })
  assert.equal(parseGlwHeader(raw), null)
  assert.equal(parseGlwHeader(new Uint8Array(3)), null)
})

test("means are per column over the rows asked for", () => {
  // 4 px wide: left half red then black, right half white; the third row must not count
  const row = (l: number[], r: number[]) => [...l, 255, ...l, 255, ...r, 255, ...r, 255]
  const white = [255, 255, 255]
  const px = new Uint8Array([...row([200, 0, 0], white), ...row([0, 0, 0], white), ...row(white, [0, 0, 0])])
  assert.deepEqual(columnMeans(px, 4, 2, 2), [[100, 0, 0], [255, 255, 255]])
  assert.throws(() => columnMeans(px, 4, 4, 2))
})

test("columns cover a width that doesn't divide evenly", () => {
  const px = new Uint8Array(50 * 4).fill(80)
  const means = columnMeans(px, 50, 1)
  assert.equal(means.length, 24)
  assert.ok(means.every((c) => c.every((v) => v === 80)))
})

test("gridLuminance averages the cells a rect touches", () => {
  const g = { cols: 2, rows: 2, cells: [0, 1, 0.2, 0.6] }
  assert.equal(gridLuminance(g, { x: 60, y: 0, w: 30, h: 40 }, 100, 100), 1)
  assert.equal(gridLuminance(g, { x: 10, y: 10, w: 80, h: 20 }, 100, 100), 0.5)
  assert.ok(Math.abs(gridLuminance(g, null, 100, 100) - 0.45) < 1e-9)
  // past the screen's edge: the nearest cell
  assert.equal(gridLuminance(g, { x: 120, y: 120, w: 10, h: 10 }, 100, 100), 0.6)
})
