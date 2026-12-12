import { test } from "node:test"
import assert from "node:assert/strict"
import { bounce, bounceDone, bounceHeight, bounceStop, done, retarget, still, valueAt } from "./rampModel.ts"

const linear = (p: number) => p

test("a ramp moves from start to target and then holds", () => {
  const r = retarget(still(0), 1, 100, 200, linear)
  assert.equal(valueAt(r, 100, linear), 0)
  assert.equal(valueAt(r, 200, linear), 0.5)
  assert.equal(valueAt(r, 400, linear), 1)
  assert.ok(!done(r, 200) && done(r, 300))
})

test("retargeting mid-flight starts from the current value", () => {
  const r = retarget(retarget(still(0), 1, 0, 100, linear), 0, 50, 100, linear)
  assert.equal(r.from, 0.5)
  assert.equal(valueAt(r, 100, linear), 0.25)
})

test("the same target does not restart the ramp", () => {
  const r = retarget(still(0), 1, 0, 100, linear)
  assert.equal(retarget(r, 1, 50, 100, linear), r)
})

test("a bounce peaks mid-hop and repeats", () => {
  const b = bounce(0, 100)
  assert.equal(bounceHeight(b, 0), 0)
  assert.equal(bounceHeight(b, 50), 1)
  assert.equal(bounceHeight(b, 150), 1)
  assert.ok(!bounceDone(b, 10_000))
})

test("stopping finishes the hop in progress", () => {
  const b = bounceStop(bounce(0, 100), 130)
  assert.equal(b.stopAfter, 2)
  assert.ok(bounceHeight(b, 150) > 0)
  assert.equal(bounceHeight(b, 200), 0)
  assert.ok(bounceDone(b, 200))
})
