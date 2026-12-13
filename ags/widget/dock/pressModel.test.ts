import { test } from "node:test"
import assert from "node:assert/strict"
import { inside, pressKind } from "./pressModel.ts"

const body = { x: 100, y: 80, w: 400, h: 60 }

test("inside is half-open", () => {
  assert.equal(inside(body, 100, 80), true)
  assert.equal(inside(body, 499.9, 139.9), true)
  assert.equal(inside(body, 500, 100), false)
  assert.equal(inside(body, 99, 100), false)
})

test("a press on an icon is the icon's", () => {
  assert.equal(pressKind(true, 1, body, 0, 0), "item")
  assert.equal(pressKind(true, 3, body, 0, 0), "item")
})

test("right-click between icons, inside the body, opens settings", () => {
  assert.equal(pressKind(false, 3, body, 300, 100), "settings")
})

test("presses beside the body are not claimed, even in the hover envelope", () => {
  assert.equal(pressKind(false, 3, body, 60, 100), "none") // past the end, where the region grows
  assert.equal(pressKind(false, 3, body, 300, 40), "none") // above the body
  assert.equal(pressKind(false, 1, body, 300, 100), "none") // left-click on the empty body: nothing
  assert.equal(pressKind(false, 3, null, 300, 100), "none") // no frame yet
})
