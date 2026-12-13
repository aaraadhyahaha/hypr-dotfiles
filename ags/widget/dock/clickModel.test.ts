import { test } from "node:test"
import assert from "node:assert/strict"
import { cycle, decide, scrollSteps, type Click } from "./clickModel.ts"
import type { AppGroup, Win } from "./types.ts"

const win = (address: string, workspaceId: number, minimized = false): Win => ({
  address, appKey: "k", title: "", workspace: String(workspaceId), workspaceId, focusHistory: 0, urgent: false, minimized,
})
const app = (...windows: Win[]): AppGroup => ({ key: "k", name: "k", desktopId: "k", windows })
const left: Click = { button: "left", shift: false, ctrl: false }

test("no windows launches; middle and shift ask for another", () => {
  assert.deepEqual(decide(app(), left, null, "cycle"), { type: "launch" })
  assert.deepEqual(decide(app(win("a", 1)), { ...left, button: "middle" }, "a", "cycle"), { type: "launch" })
  assert.deepEqual(decide(app(win("a", 1)), { ...left, shift: true }, "a", "cycle"), { type: "launch" })
})

test("right and ctrl-click open the menu", () => {
  assert.deepEqual(decide(app(), { ...left, button: "right" }, null, "cycle"), { type: "menu" })
  assert.deepEqual(decide(app(), { ...left, ctrl: true }, null, "cycle"), { type: "menu" })
})

test("an unfocused app focuses its most recent visible window", () => {
  assert.deepEqual(decide(app(win("m", 1, true), win("a", 2), win("b", 1)), left, "z", "cycle"), { type: "focus", address: "a" })
})

test("all minimized restores the most recent", () => {
  assert.deepEqual(decide(app(win("m", 1, true)), left, null, "cycle"), { type: "restore", address: "m" })
})

test("clicking the focused app follows the setting", () => {
  const two = app(win("b", 2), win("a", 1))
  assert.deepEqual(decide(two, left, "a", "cycle"), { type: "focus", address: "b" })
  assert.deepEqual(decide(two, left, "a", "minimize"), { type: "minimize", address: "a" })
  assert.deepEqual(decide(two, left, "a", "none"), { type: "none" })
  assert.deepEqual(decide(app(win("a", 1)), left, "a", "cycle"), { type: "none" })
})

test("cycling runs in workspace order both ways", () => {
  const ws = [win("c", 3), win("a", 1), win("b", 2)]
  assert.equal(cycle(ws, "c", 1), "a")
  assert.equal(cycle(ws, "a", -1), "c")
})

test("scrollSteps: one step per wheel notch", () => {
  assert.deepEqual(scrollSteps(0, 1, "wheel"), { steps: 1, acc: 0 })
  assert.deepEqual(scrollSteps(0, -1, "wheel"), { steps: -1, acc: 0 })
})

test("scrollSteps: 120 surface px per step, remainder carried", () => {
  let r = scrollSteps(0, 50, "surface")
  assert.deepEqual(r, { steps: 0, acc: 50 })
  r = scrollSteps(r.acc, 80, "surface")
  assert.deepEqual(r, { steps: 1, acc: 10 })
  assert.equal(scrollSteps(0, -250, "surface").steps, -2)
})
