import { test } from "node:test"
import assert from "node:assert/strict"
import { dropIndex, isRemoval, pinnedAfterDrop, placeAt, placeGaps, resizedSize } from "./reorderModel.ts"

test("drop index counts passed centres", () => {
  assert.equal(dropIndex([10, 20, 30], 5), 0)
  assert.equal(dropIndex([10, 20, 30], 25), 2)
  assert.equal(dropIndex([10, 20, 30], 99), 3)
})

test("placeAt moves, inserts and clamps", () => {
  assert.deepEqual(placeAt(["a", "b", "c"], "a", 2), ["b", "c", "a"])
  assert.deepEqual(placeAt(["a", "b"], "x", 1), ["a", "x", "b"])
  assert.deepEqual(placeAt(["a", "b"], "a", 9), ["b", "a"])
})

test("removal needs a clear drag away", () => {
  assert.ok(!isRemoval(48, 48))
  assert.ok(isRemoval(73, 48))
})

test("dropping pins the dragged app and the running apps left of it", () => {
  const pinned = ["a", "b", "c"]
  const apps = ["a", "b", "c", "x", "y"] // x and y are running, unpinned
  assert.deepEqual(pinnedAfterDrop(pinned, apps, "a", 2), ["b", "c", "a"]) // past the third, before x
  assert.deepEqual(pinnedAfterDrop(pinned, apps, "a", 3), ["b", "c", "x", "a"]) // x is left of it: pinned too
  assert.deepEqual(pinnedAfterDrop(pinned, apps, "y", 1), ["a", "y", "b", "c"]) // x stays unpinned
  assert.deepEqual(pinnedAfterDrop(pinned, apps, "y", 4), ["a", "b", "c", "x", "y"])
  assert.deepEqual(pinnedAfterDrop(pinned, apps, "b", 1), pinned) // its own place
  assert.deepEqual(pinnedAfterDrop(pinned, apps, "c", 99), ["a", "b", "x", "y", "c"]) // clamped to the end
})

test("class: apps can't be pinned and don't get pinned by a drop either", () => {
  assert.equal(pinnedAfterDrop(["a"], ["a", "class:foo"], "class:foo", 0), null)
  assert.deepEqual(pinnedAfterDrop(["a", "b"], ["a", "b", "class:foo", "x"], "a", 3), ["b", "x", "a"])
})

test("pinned apps that are not shown keep their place after the neighbour they had", () => {
  assert.deepEqual(pinnedAfterDrop(["a", "gone", "b"], ["a", "b"], "a", 1), ["b", "a", "gone"]) // it followed a
  assert.deepEqual(pinnedAfterDrop(["gone", "a", "b"], ["a", "b"], "b", 0), ["gone", "b", "a"])
})

test("placeholders stand among the draggable icons, before the separator", () => {
  const section = [true, true, true, false, false] // three apps, then a separator and the trash
  const row = (skip: number, gaps: number[]) =>
    placeGaps(section, skip, gaps)
      .map((p) => ("gap" in p ? `g${p.gap}` : `${p.item}`))
      .join(" ")
  assert.equal(row(-1, []), "0 1 2 3 4")
  assert.equal(row(1, [1]), "0 g0 2 3 4") // its own place
  assert.equal(row(0, [2]), "1 2 g0 3 4") // after the last icon
  assert.equal(row(2, [0]), "g0 0 1 3 4")
  assert.equal(row(1, [0, 2]), "g0 0 2 g1 3 4") // an old placeholder fading while a new one grows
})

test("an icon still leaving doesn't count toward drop indices", () => {
  const section = [true, false, true] // a, leaving, c
  const row = placeGaps(section, -1, [1]).map((p) => ("gap" in p ? "g" : `${p.item}`))
  assert.deepEqual(row, ["0", "g", "1", "2"])
})

test("resizing follows the pointer away from the edge and clamps to even sizes", () => {
  assert.equal(resizedSize(48, 30), 78)
  assert.equal(resizedSize(48, 31), 80)
  assert.equal(resizedSize(48, 500), 96)
  assert.equal(resizedSize(48, -500), 32)
})
