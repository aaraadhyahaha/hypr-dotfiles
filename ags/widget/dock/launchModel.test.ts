import { test } from "node:test"
import assert from "node:assert/strict"
import { decide, type Click } from "./clickModel.ts"
import { guardLaunch } from "./launchModel.ts"
import type { AppGroup } from "./types.ts"

const left: Click = { button: "left", shift: false, ctrl: false }
const none: AppGroup = { key: "k", name: "k", desktopId: "k", windows: [] }

test("a second plain click while the app is starting does nothing", () => {
  const a = decide(none, left, null, "cycle")
  assert.deepEqual(a, { type: "launch" })
  assert.deepEqual(guardLaunch(a, left, false), { type: "launch" })
  assert.deepEqual(guardLaunch(a, left, true), { type: "none" })
})

test("middle and Shift-click still ask for another window while it starts", () => {
  for (const click of [{ ...left, button: "middle" as const }, { ...left, shift: true }]) {
    assert.deepEqual(guardLaunch(decide(none, click, null, "cycle"), click, true), { type: "launch" })
  }
})

test("only launches are guarded", () => {
  const menu = decide(none, { ...left, button: "right" }, null, "cycle")
  assert.deepEqual(guardLaunch(menu, left, true), { type: "menu" })
  assert.deepEqual(guardLaunch({ type: "focus", address: "a" }, left, true), { type: "focus", address: "a" })
})
