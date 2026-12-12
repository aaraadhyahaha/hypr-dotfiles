import { test } from "node:test"
import assert from "node:assert/strict"
import { dropIndex, isRemoval, placeAt } from "./reorderModel.ts"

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
