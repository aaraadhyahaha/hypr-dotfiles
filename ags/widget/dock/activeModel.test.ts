import { test } from "node:test"
import assert from "node:assert/strict"
import { activeFromEvent, focusedAddress } from "./activeModel.ts"
import { decide } from "./clickModel.ts"
import type { AppGroup, Win } from "./types.ts"

const win = (address: string, focusHistory: number): Win => ({
  address, appKey: "k", title: "", workspace: "1", workspaceId: 1, focusHistory, urgent: false, minimized: false,
})

test("the compositor's active window is focused only while it is one of the windows", () => {
  const ws = [{ address: "0xa" }, { address: "0xb" }]
  assert.equal(focusedAddress(ws, "0xb"), "0xb")
  assert.equal(focusedAddress(ws, "0xz"), null)
  assert.equal(focusedAddress(ws, null), null)
  assert.equal(focusedAddress([], "0xa"), null)
})

test("the active event carries an address, or nothing on an empty workspace", () => {
  assert.equal(activeFromEvent("5581a2,kitty"), "0x5581a2")
  assert.equal(activeFromEvent("0x5581a2"), "0x5581a2")
  assert.equal(activeFromEvent(""), "")
  assert.equal(activeFromEvent(" "), "")
})

test("focus on an empty workspace: a click focuses the most recent window instead of cycling", () => {
  const app: AppGroup = { key: "k", name: "k", desktopId: "k", windows: [win("0xa", 0), win("0xb", 1)] }
  const left = { button: "left", shift: false, ctrl: false } as const
  const none = focusedAddress(app.windows, null)
  assert.deepEqual(decide(app, left, none, "cycle"), { type: "focus", address: "0xa" })
  assert.deepEqual(decide(app, left, none, "minimize"), { type: "focus", address: "0xa" })
  // and with real focus on the newest window it still cycles
  assert.deepEqual(decide(app, left, focusedAddress(app.windows, "0xa"), "cycle"), { type: "focus", address: "0xb" })
})
