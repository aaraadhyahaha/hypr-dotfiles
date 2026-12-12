import { test } from "node:test"
import assert from "node:assert/strict"
import { keepLive, markActive, markUrgent } from "./urgentModel.ts"

test("an urgent event marks a window unless it is the active one", () => {
  assert.deepEqual([...markUrgent(new Set(), "0xa", "0xb")], ["0xa"])
  assert.deepEqual([...markUrgent(new Set(), "0xa", "0xa")], [])
})

test("only becoming active clears urgency, not other windows", () => {
  const u = new Set(["0xa", "0xb"])
  assert.deepEqual([...markActive(u, "0xa")], ["0xb"])
  assert.deepEqual([...markActive(u, "0xc")], ["0xa", "0xb"])
})

test("closed windows drop out", () => {
  assert.deepEqual([...keepLive(new Set(["0xa", "0xb"]), new Set(["0xb"]))], ["0xb"])
})
