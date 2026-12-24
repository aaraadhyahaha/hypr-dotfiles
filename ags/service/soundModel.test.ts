import { test } from "node:test"
import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { lowMark, noticeDue, soundArgv, type Sound } from "./soundModel.ts"

test("every sound has its file", () => {
  const dir = new URL("../assets/sounds", import.meta.url).pathname
  for (const name of ["open", "close", "notice", "done", "warn"] as Sound[]) assert.ok(existsSync(soundArgv(dir, name).at(-1)!))
})

test("notifications close together make one sound", () => {
  assert.equal(noticeDue(5000, 5400), false)
  assert.equal(noticeDue(5000, 6000), true)
  assert.equal(noticeDue(9000, 100), true) // the clock was set back
})

test("the battery warns once at each mark, only while discharging", () => {
  assert.equal(lowMark(21, 20, true), 20)
  assert.equal(lowMark(20, 19, true), null)
  assert.equal(lowMark(11, 10, true), 10)
  assert.equal(lowMark(30, 8, true), 10) // after a long sleep: the lower one only
  assert.equal(lowMark(21, 20, false), null)
  assert.equal(lowMark(null, 15, true), null) // the shell just started
})
