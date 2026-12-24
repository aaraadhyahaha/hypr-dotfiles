import { test } from "node:test"
import assert from "node:assert/strict"
import { CLOSING, DURATIONS } from "../common/motionTokens.ts"
import { appsOf, closingAt, LENGTH, wording } from "./closingModel.ts"

test("starts as the untouched desktop, ends as the mark", () => {
  assert.deepEqual(closingAt(0), { cover: 0, open: 1, wall: 1 })
  assert.deepEqual(closingAt(CLOSING.close + DURATIONS.base), { cover: 1, open: 0, wall: 0 })
  assert.deepEqual(closingAt(LENGTH + 5000), { cover: 1, open: 0, wall: 0 })
})

test("the wallpaper covers the desktop before it shows the mark, and lands before it turns white", () => {
  for (let ms = 0; ms <= CLOSING.close; ms++) assert.equal(closingAt(ms).wall, 1)
  assert.ok(closingAt(DURATIONS.base).open > 0.9) // hardly moved while the bar still fades
})

test("adds a second at most", () => assert.ok(LENGTH <= 1000))

test("wording", () => {
  assert.equal(wording("shutdown", ["Code"]).title, "Code is still open")
  assert.equal(wording("reboot", ["Code"]).message, "It may have unsaved work. The computer restarts once it closes.")
  assert.equal(wording("logout", ["Code", "Papers"]).title, "2 apps are still open")
  assert.equal(wording("logout", ["Code", "Papers"]).message, "They may have unsaved work. You are logged out once they close.")
})

test("one entry per app", () => {
  const windows = [{ address: "0x1", class: "code" }, { address: "0x2", class: "odd" }, { address: "0x3", class: "Code" }]
  const keyOf = (c: string) => (c.toLowerCase() === "code" ? "code" : null)
  assert.deepEqual(appsOf(windows, keyOf).map((a) => [a.key, a.address]), [["code", "0x1"], ["odd", "0x2"]])
})
