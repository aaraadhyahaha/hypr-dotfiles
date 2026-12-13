import { test } from "node:test"
import assert from "node:assert/strict"
import { menuPoint } from "./menuModel.ts"

const W = 1920
const H = 1200
const EXTENT = 130

for (const rect of [
  { x: 400, y: 500, w: 60, h: 80 },
  { x: 400, y: 500, w: 0, h: 0 },
]) {
  test(`menu point clears the dock, rect ${rect.w}x${rect.h}`, () => {
    const b = menuPoint("bottom", rect, W, H, EXTENT, 8)
    const l = menuPoint("left", rect, W, H, EXTENT, 8)
    const r = menuPoint("right", rect, W, H, EXTENT, 8)
    assert.deepEqual(b, { x: rect.x + rect.w / 2, y: H - 138 })
    assert.deepEqual(l, { x: 138, y: rect.y + rect.h / 2 })
    assert.deepEqual(r, { x: W - 138, y: rect.y + rect.h / 2 })
    assert.ok(H - b.y > EXTENT && l.x > EXTENT && W - r.x > EXTENT)
  })
}
