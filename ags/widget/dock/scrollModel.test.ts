import { test } from "node:test"
import assert from "node:assert/strict"
import { FRESH_SCROLL, scrollBurst } from "./scrollModel.ts"

const IDLE = 500

test("a burst on one icon adds up to a step", () => {
  let s = FRESH_SCROLL
  let steps = 0
  for (const t of [1000, 1016, 1032, 1048]) {
    const r = scrollBurst(s, "a", 50, "surface", t, IDLE)
    s = r.state
    steps += r.steps
  }
  assert.equal(steps, 1) // 200px of 120 per step
  assert.equal(s.acc, 80)
})

test("the remainder is dropped after an idle gap", () => {
  const first = scrollBurst(FRESH_SCROLL, "a", 100, "surface", 1000, IDLE)
  assert.equal(first.steps, 0)
  assert.equal(first.state.acc, 100)
  // at the edge of the gap it still carries over
  assert.equal(scrollBurst(first.state, "a", 30, "surface", 1000 + IDLE, IDLE).steps, 1)
  // past the gap it starts again: 30px is no step
  const later = scrollBurst(first.state, "a", 30, "surface", 1000 + IDLE + 1, IDLE)
  assert.equal(later.steps, 0)
  assert.equal(later.state.acc, 30)
})

test("the remainder doesn't follow the pointer to another icon", () => {
  const first = scrollBurst(FRESH_SCROLL, "a", 100, "surface", 1000, IDLE)
  const other = scrollBurst(first.state, "b", 30, "surface", 1010, IDLE)
  assert.equal(other.steps, 0)
  assert.equal(other.state.acc, 30)
  assert.equal(other.state.key, "b")
})

test("wheel notches are one step each and leave nothing over", () => {
  const r = scrollBurst(FRESH_SCROLL, "a", 1, "wheel", 5, IDLE)
  assert.equal(r.steps, 1)
  assert.equal(r.state.acc, 0)
  assert.equal(scrollBurst(FRESH_SCROLL, "a", -2, "wheel", 5, IDLE).steps, -2)
})
