import { test } from "node:test"
import assert from "node:assert/strict"
import { bool, clamp, clamp01, num } from "./values.ts"

test("clamp keeps a value in its range", () => {
  assert.deepEqual([-1, 3, 9].map((v) => clamp(v, 0, 5)), [0, 3, 5])
  assert.deepEqual([-1, 0.4, 9].map(clamp01), [0, 0.4, 1])
})

test("an empty range gives its low end", () => {
  assert.equal(clamp(3, 0, -1), 0)
})

test("saved values: kept in range, or the default", () => {
  assert.equal(num(9, 0, 5, 2), 5)
  for (const v of ["3", null, undefined, NaN, Infinity]) assert.equal(num(v, 0, 5, 2), 2)
  assert.equal(bool(false, true), false)
  assert.equal(bool("no", true), true)
})
