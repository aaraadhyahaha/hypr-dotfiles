import { test } from "node:test"
import assert from "node:assert/strict"
import { columnUnder } from "./panelModel.ts"

test("a panel's column ends at its title's right edge", () => {
  assert.deepEqual(columnUnder(1300, 1536, 4, 320, 500), { right: 236, w: 320, h: 500 })
})

test("a column stays off the screen's sides", () => {
  assert.equal(columnUnder(1536, 1536, 4, 640, 400).right, 4)
  assert.deepEqual(columnUnder(200, 1536, 4, 320, 400), { right: 1536 - 324, w: 320, h: 400 })
})
