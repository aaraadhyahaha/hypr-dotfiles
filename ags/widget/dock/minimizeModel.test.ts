import { test } from "node:test"
import assert from "node:assert/strict"
import { cornerSize, forget, ordered, parseMin, reconcile, record, restoreSet, thumbCrop, thumbRects, IN_FLIGHT } from "./minimizeModel.ts"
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

test("a thumbnail is a square cut from inside the window", () => {
  for (const [w, h] of [[480, 270], [200, 480], [300, 300], [480, 1]]) {
    const c = thumbCrop(w, h)
    assert.ok(c.side >= 1 && c.x + c.side <= w && c.y + c.side <= h)
  }
})

test("thumbnail and app icon sit on physical px at rest, at every scale", () => {
  for (const dpr of [1, 1.2, 1.25, 1.5, 2]) {
    const sq = { x: Math.round(101 * dpr) / dpr, y: 10, w: 48, h: 48 }
    const { picture, corner } = thumbRects(sq, 1, dpr)
    for (const v of [...Object.values(picture), ...Object.values(corner)])
      assert.ok(Math.abs(v * dpr - Math.round(v * dpr)) < 1e-6, `${v} at ${dpr}`)
    assert.ok(Math.abs(corner.x + corner.w - (sq.x + 48)) <= 1 / dpr)
  }
  // magnified: the same layout, larger
  const { picture } = thumbRects({ x: 0, y: 0, w: 72, h: 72 }, 1.5, 1)
  assert.deepEqual(picture, { x: 3, y: 3, w: 66, h: 66 })
  assert.equal(cornerSize(48), 20)
})
