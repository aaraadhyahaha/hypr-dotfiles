import { test } from "node:test"
import assert from "node:assert/strict"
import { forget, ordered, parseMin, reconcile, record, IN_FLIGHT } from "./minimizeModel.ts"
import { MIN_WORKSPACE } from "./groupModel.ts"

const at = (address: string, workspace: string) => ({ address, workspace })

test("record and forget", () => {
  const s = record({}, "a", 3, 10)
  assert.deepEqual(s, { a: { origin: 3, at: 10 } })
  assert.deepEqual(forget(s, "a"), {})
})

test("a hidden app's windows are marked and survive a save", () => {
  const s = record({}, "a", 2, 10, true)
  assert.deepEqual(parseMin(JSON.stringify(s)), { a: { origin: 2, at: 10, hidden: true } })
})

test("a fresh record survives until the window arrives", () => {
  const s = record({}, "a", 1, 1000)
  assert.ok("a" in reconcile(s, [at("a", "1")], 1100))
  assert.ok(!("a" in reconcile(s, [at("a", "1")], 1000 + IN_FLIGHT)))
})

test("closed windows drop out; unrecorded hidden ones are adopted", () => {
  const s = record({}, "gone", 1, 0)
  assert.deepEqual(reconcile(s, [at("b", MIN_WORKSPACE)], 9000), { b: { origin: 0, at: 9000 } })
})

test("oldest first", () => {
  assert.deepEqual(ordered({ b: { origin: 1, at: 1 }, a: { origin: 1, at: 2 } }), ["b", "a"])
})

test("junk parses to nothing", () => {
  assert.deepEqual(parseMin("{"), {})
  assert.deepEqual(parseMin(null), {})
  assert.deepEqual(parseMin('{"a":{"origin":2,"at":5},"b":1}'), { a: { origin: 2, at: 5 } })
})
