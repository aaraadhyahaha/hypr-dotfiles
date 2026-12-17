import { test } from "node:test"
import assert from "node:assert/strict"
import { deskTime, type Pomo } from "./deskTimeModel.ts"

const NOW = 1_797_490_000_000
const off: Pomo = { running: false, remaining: 1500, phase: "focus" }
const cont = (state: string, min: number | null) =>
  JSON.stringify({ state, ends_at: min === null ? null : NOW + min * 60000 })

test("whole minutes, rounded up, never seconds", () => {
  assert.equal(deskTime(cont("focus", 26.2), off, NOW), "27 min")
  assert.equal(deskTime(cont("focus", 0.1), off, NOW), "1 min")
  assert.equal(deskTime(null, { running: true, remaining: 1500, phase: "focus" }, NOW), "25 min")
})

test("breaks and overtime say so", () => {
  assert.equal(deskTime(cont("break", 5), off, NOW), "break 5 min")
  assert.equal(deskTime(null, { running: true, remaining: 300, phase: "short" }, NOW), "break 5 min")
  assert.equal(deskTime(cont("overtime", -4.5), off, NOW), "+4 min")
})

test("nothing running is empty: paused, ready, no file, a broken or stale one", () => {
  for (const t of [cont("paused", null), cont("ready", null), null, "{", cont("focus", -3)])
    assert.equal(deskTime(t, off, NOW), "")
})

test("with both running, the one that ends first", () => {
  assert.equal(deskTime(cont("focus", 40), { running: true, remaining: 600, phase: "focus" }, NOW), "10 min")
  assert.equal(deskTime(cont("focus", 8), { running: true, remaining: 600, phase: "focus" }, NOW), "8 min")
})
