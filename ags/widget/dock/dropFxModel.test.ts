import { test } from "node:test"
import assert from "node:assert/strict"
import { dropText, fallAt, labelAnchor, swollen, type Fall } from "./dropFxModel.ts"

const lin = (t: number) => t
const icon = { x: 100, y: 100, w: 48, h: 48 }
const can = { x: 94, y: 88, w: 60, h: 60 }
const mid = (r: { x: number; y: number; w: number; h: number }) => [r.x + r.w / 2, r.y + r.h / 2]

test("the label says what letting go does", () => {
  assert.equal(dropText("trash", "Trash"), "Move to Trash")
  assert.equal(dropText("open", "Firefox"), "Open in Firefox")
  assert.equal(dropText("stack", "Downloads"), "Add to Dock")
  assert.equal(dropText("none", "Firefox"), null)
  assert.equal(dropText("pin", null), null)
})

test("an icon swells away from the screen edge, and never shrinks", () => {
  assert.deepEqual(swollen("bottom", icon, 60), can)
  assert.deepEqual(swollen("left", icon, 60), { x: 100, y: 94, w: 60, h: 60 })
  assert.deepEqual(swollen("right", icon, 60), { x: 88, y: 94, w: 60, h: 60 })
  assert.deepEqual(swollen("bottom", can, 48), can)
})

test("the label clears an open lid on a bottom dock only", () => {
  assert.deepEqual(labelAnchor("bottom", can, true), { x: 94, y: 74, w: 60, h: 74 })
  assert.equal(labelAnchor("bottom", can, false), can)
  assert.equal(labelAnchor("left", can, true), can)
})

test("with a lid the file goes above the can, then down into it, opaque all the way", () => {
  const f: Fall = { from: icon, t0: 0, over: 160, into: 160, lid: true }
  assert.deepEqual(fallAt(f, can, 0, lin, lin), { rect: icon, opacity: 1 })
  assert.deepEqual(mid(fallAt(f, can, 160, lin, lin).rect), [124, 82])
  const end = fallAt(f, can, 320, lin, lin)
  assert.deepEqual(mid(end.rect), [124, 124])
  assert.equal(end.rect.w, 24)
  assert.equal(end.opacity, 1)
})

test("without one it shrinks into the icon and is gone", () => {
  const f: Fall = { from: icon, t0: 0, over: 0, into: 200, lid: false }
  const end = fallAt(f, can, 200, lin, lin)
  assert.equal(end.opacity, 0)
  assert.deepEqual(mid(end.rect), [124, 118])
  assert.equal(fallAt({ ...f, into: 0 }, can, 0, lin, lin).opacity, 0) // animations off
})
