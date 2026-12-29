import { test } from "node:test"
import assert from "node:assert/strict"
import { trayMark } from "./trayMarks.ts"

test("a mark is found by the app's name, in any case", () => {
  assert.ok(trayMark("Todoist"))
  assert.ok(trayMark(null, "", "continuum"))
})

test("other apps have none", () => {
  assert.equal(trayMark("Steam", undefined), null)
  assert.equal(trayMark("constructor"), null)
})
