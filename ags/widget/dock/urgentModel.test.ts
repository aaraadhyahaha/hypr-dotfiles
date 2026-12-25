import { test } from "node:test"
import assert from "node:assert/strict"
import { ANSWER_WITHIN, answersOpening, keepLive, markActive, markUrgent } from "./urgentModel.ts"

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

test("a request comes forward only right after the user opened something", () => {
  assert.equal(answersOpening("0xa", "0xb", 200), true)
  assert.equal(answersOpening("0xa", null, ANSWER_WITHIN), true)
  assert.equal(answersOpening("0xa", "0xb", ANSWER_WITHIN + 1), false)
  assert.equal(answersOpening("0xa", "0xb", Infinity), false)
  assert.equal(answersOpening("0xa", "0xa", 200), false)
})
