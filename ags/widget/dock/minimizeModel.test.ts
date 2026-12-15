import { test } from "node:test"
import assert from "node:assert/strict"
import { cornerSize, forget, ordered, parseMin, reconcile, record, restoreSet, thumbRects, IN_FLIGHT } from "./minimizeModel.ts"
import { MIN_WORKSPACE } from "./groupModel.ts"

const at = (address: string, workspace: string) => ({ address, workspace })

test("record and forget", () => {
  const s = record({}, "a", 3, 10)
  assert.deepEqual(s, { a: { origin: 3, at: 10 } })
  assert.deepEqual(forget(s, "a"), {})
})

test("a hidden app's windows are marked and survive a save", () => {
  const s = record({}, "a", 2, 10, true)
  assert.deepEqual(parseMin(JSON.stringify(s)), { a: { origin: 2, at: 10, hidden: true } })
})

test("a fresh record survives until the window arrives", () => {
  const s = record({}, "a", 1, 1000)
  assert.ok("a" in reconcile(s, [at("a", "1")], 1100))
  assert.ok(!("a" in reconcile(s, [at("a", "1")], 1000 + IN_FLIGHT)))
})

test("closed windows drop out; unrecorded hidden ones are adopted", () => {
  const s = record({}, "gone", 1, 0)
  assert.deepEqual(reconcile(s, [at("b", MIN_WORKSPACE)], 9000), { b: { origin: 0, at: 9000 } })
})

test("oldest first", () => {
  assert.deepEqual(ordered({ b: { origin: 1, at: 1 }, a: { origin: 1, at: 2 } }), ["b", "a"])
})

test("junk parses to nothing", () => {
  assert.deepEqual(parseMin("{"), {})
  assert.deepEqual(parseMin(null), {})
  assert.deepEqual(parseMin('{"a":{"origin":2,"at":5},"b":1}'), { a: { origin: 2, at: 5 } })
})

test("clicking a hidden app restores all it hid; a minimized window comes back alone", () => {
  const s = record(record(record({}, "a", 1, 1, true), "b", 1, 2, true), "c", 1, 3)
  assert.deepEqual(restoreSet(s, ["b", "c", "a"], "b"), ["b", "a"])
  assert.deepEqual(restoreSet(s, ["b", "c", "a"], "c"), ["c"])
  assert.deepEqual(restoreSet({}, ["x"], "x"), ["x"])
})

test("a thumbnail keeps its shape, and its app icon stays inside the square", () => {
  const sq = { x: 100, y: 10, w: 48, h: 48 }
  for (const [w, h] of [[1920, 1080], [400, 1200], [300, 300]]) {
    const { picture, corner } = thumbRects(sq, w, h)
    assert.equal(Math.max(picture.w, picture.h), 48)
    assert.ok(Math.abs(picture.w - (picture.h * w) / h) <= 4) // rounded to even px
    for (const v of [...Object.values(picture), ...Object.values(corner)]) assert.equal(v % 2, 0)
    // magnified: the same picture, larger
    const big = thumbRects({ x: 100, y: 10, w: 72, h: 72 }, w, h, 1.5)
    assert.equal(big.picture.w, picture.w * 1.5)
    assert.equal(big.corner.w, corner.w * 1.5)
    assert.ok(corner.x + corner.w <= 148 + 1e-9 && corner.y + corner.h <= 58 + 1e-9)
    assert.ok(corner.x >= 100 && corner.y >= 10)
  }
  assert.equal(cornerSize(48), 20)
})
