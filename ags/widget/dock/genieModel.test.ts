import { test } from "node:test"
import assert from "node:assert/strict"
import { covered, devicePx, opacityOf, type Seen } from "./genieModel.ts"

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≉ ${b}`)

test("a window's device px round edge by edge, from its monitor", () => {
  assert.deepEqual(devicePx([12, 62], [750, 790], { x: 0, y: 0 }, 1.25), { x: 15, y: 78, w: 938, h: 987 })
  assert.deepEqual(devicePx([1548, 62], [750, 790], { x: 1536, y: 0 }, 1.25), { x: 15, y: 78, w: 938, h: 987 })
})

test("covered: floating windows lie over tiled ones, the focused one over floating ones", () => {
  const w = (address: string, floating: boolean, focus: number, x = 0): Seen => ({ address, floating, focus, at: [x, 0], size: [100, 100] })
  assert.equal(covered(w("a", false, 0), [w("b", true, 1)]), true)
  assert.equal(covered(w("a", false, 1), [w("b", false, 0)]), false)
  assert.equal(covered(w("a", true, 0), [w("b", true, 1)]), false)
  assert.equal(covered(w("a", true, 1), [w("b", true, 0)]), true)
  assert.equal(covered(w("a", false, 0), [w("b", true, 1, 200)]), false)
})

test("opacity: a rule's override replaces the configured value", () => {
  near(opacityOf(1, false, 0.9), 0.9)
  near(opacityOf(0.92, true, 0.8), 0.92)
})
