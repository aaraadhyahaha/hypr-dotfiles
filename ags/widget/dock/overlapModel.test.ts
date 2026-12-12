import test from "node:test"
import assert from "node:assert/strict"
import { coverageOf, intersects, overlapped } from "./overlapModel.ts"

const box = (workspaceId: number, x: number, y: number, w = 100, h = 100, fullscreen = false) => ({ workspaceId, x, y, w, h, fullscreen })

test("only the visible workspace and a shown special one count", () => {
  const c = coverageOf(
    [box(1, 0, 0), box(2, 5, 5), box(-98, 9, 9), box(-99, 1, 1)],
    [{ name: "A", workspaceId: 1, specialId: -98 }],
  )
  assert.equal(c.A.rects.length, 2)
  assert.equal(c.A.fullscreen, false)
})

test("no special workspace shown: special windows are ignored", () => {
  const c = coverageOf([box(-99, 0, 0)], [{ name: "A", workspaceId: 1, specialId: 0 }])
  assert.equal(c.A.rects.length, 0)
})

test("fullscreen is reported for the visible workspace only", () => {
  const boxes = [box(1, 0, 0, 10, 10, true), box(2, 0, 0, 10, 10, true)]
  assert.equal(coverageOf(boxes, [{ name: "A", workspaceId: 1, specialId: 0 }]).A.fullscreen, true)
  assert.equal(coverageOf(boxes, [{ name: "A", workspaceId: 3, specialId: 0 }]).A.fullscreen, false)
})

test("touching edges do not intersect", () => {
  assert.equal(intersects({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 }), false)
  assert.equal(intersects({ x: 0, y: 0, w: 10, h: 10 }, { x: 9, y: 9, w: 10, h: 10 }), true)
  assert.equal(overlapped([{ x: 0, y: 0, w: 5, h: 5 }], { x: 6, y: 6, w: 5, h: 5 }), false)
})
