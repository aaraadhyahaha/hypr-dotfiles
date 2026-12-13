import { test } from "node:test"
import assert from "node:assert/strict"
import { barSlots } from "./barModel.ts"

for (const width of [1280, 1920, 1366, 1281]) {
  for (const nat of [210, 211, 212, 213, 214.4, 0, 305]) {
    test(`barSlots ${width} / ${nat}`, () => {
      const s = barSlots(width, nat, 0)
      assert.ok(s.centre.w >= Math.ceil(nat))
      assert.ok(s.centre.w - Math.ceil(nat) < 4)
      assert.equal((width - s.centre.w) % 4, 0)
      assert.equal(s.centre.x % 2, 0)
      assert.equal(s.centre.x + s.centre.w / 2, width / 2)
      assert.equal(s.start.x, 0)
      assert.equal(s.start.w, s.centre.x)
      assert.equal(s.end.x, s.centre.x + s.centre.w)
      assert.equal(s.end.x + s.end.w, width)
    })
  }
}

test("barSlots margin", () => {
  const s = barSlots(1280, 210, 8)
  assert.equal(s.start.x, 8)
  assert.equal(s.start.x + s.start.w, s.centre.x)
  assert.equal(s.end.x + s.end.w, 1272)
})

test("barSlots never overflows", () => {
  const s = barSlots(300, 900, 0)
  assert.ok(s.centre.w <= 300 && s.centre.x >= 0 && s.start.w >= 0 && s.end.w >= 0)
})
