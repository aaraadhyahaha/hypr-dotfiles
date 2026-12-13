import { test } from "node:test"
import assert from "node:assert/strict"
import { hsv, nearestTone, tankHeight, toneFromPixels } from "./bloomModel.ts"

const fill = (n: number, ...px: number[]) => Array.from({ length: n }, () => px).flat()

test("hsv: primaries and grey", () => {
  assert.deepEqual(hsv(255, 0, 0), [0, 1, 255])
  assert.deepEqual(hsv(0, 0, 255), [240, 1, 255])
  assert.deepEqual(hsv(128, 128, 128), [0, 0, 128])
})

test("nearestTone wraps around the hue circle", () => {
  assert.equal(nearestTone(355), "coral")
  assert.equal(nearestTone(210), "blue")
  assert.equal(nearestTone(120), "green")
  assert.equal(nearestTone(45), "amber")
  assert.equal(nearestTone(275), "violet")
})

test("toneFromPixels: a blue icon is blue, a red one coral", () => {
  assert.equal(toneFromPixels(fill(16, 40, 110, 230, 255)), "blue")
  assert.equal(toneFromPixels(fill(16, 230, 60, 50, 255)), "coral")
  assert.equal(toneFromPixels(fill(16, 60, 180, 90, 255)), "green")
})

test("toneFromPixels: grey, black, empty and transparent are slate", () => {
  assert.equal(toneFromPixels(fill(16, 200, 200, 205, 255)), "slate")
  assert.equal(toneFromPixels(fill(16, 10, 0, 30, 255)), "slate")
  assert.equal(toneFromPixels([]), "slate")
  assert.equal(toneFromPixels(fill(16, 255, 0, 0, 0)), "slate")
})

test("toneFromPixels: a grey tile with a small colour mark is still that colour", () => {
  const px = [...fill(12, 220, 220, 220, 255), ...fill(4, 240, 150, 60, 255)]
  assert.equal(toneFromPixels(px), "orange")
})

test("toneFromPixels: the bigger colour wins", () => {
  const px = [...fill(10, 120, 90, 240, 255), ...fill(3, 60, 180, 90, 255)]
  assert.equal(toneFromPixels(px), "violet")
})

test("tankHeight clamps and rounds", () => {
  assert.equal(tankHeight(50, 170), 85)
  assert.equal(tankHeight(-5, 170), 0)
  assert.equal(tankHeight(140, 170), 170)
  assert.equal(tankHeight(NaN, 170), 0)
  assert.equal(tankHeight(33, 170), 56)
})
