import { test } from "node:test"
import assert from "node:assert/strict"
import { fire, step, type HideCtx, type HideState } from "./hideModel.ts"
import { TIMING } from "./configModel.ts"

const ctx = (c: Partial<HideCtx> = {}): HideCtx => ({
  mode: "dodge", overlapped: false, fullscreen: false, blocked: false, focus: false, inEdge: false, inDock: false, held: false, ...c,
})
const hidden: HideState = { visible: false, pending: null }
const shown: HideState = { visible: true, pending: null }

test("dodge: an empty workspace shows at once, a covering window hides after a delay", () => {
  assert.deepEqual(step(hidden, ctx()).state, shown)
  const s = step(shown, ctx({ overlapped: true }))
  assert.equal(s.timer, TIMING.hide)
  assert.equal(s.state.visible, true)
  assert.deepEqual(fire(s.state), hidden)
})

test("the edge reveals after a dwell, and leaving early cancels", () => {
  const s = step(hidden, ctx({ overlapped: true, inEdge: true }))
  assert.equal(s.timer, TIMING.reveal)
  const left = step(s.state, ctx({ overlapped: true }))
  assert.equal(left.timer, "cancel")
  assert.deepEqual(left.state, hidden)
})

test("a repeated event keeps the running timer", () => {
  const first = step(shown, ctx({ overlapped: true }))
  assert.equal(step(first.state, ctx({ overlapped: true })).timer, "keep")
})

test("pointer in the dock or an open menu keeps it up", () => {
  assert.equal(step(shown, ctx({ overlapped: true, inDock: true })).timer, "cancel")
  assert.deepEqual(step(hidden, ctx({ mode: "autohide", held: true })).state, shown)
})

test("autohide stays hidden without the edge", () => {
  assert.deepEqual(step(hidden, ctx({ mode: "autohide" })).state, hidden)
})

test("fullscreen hides at once and the edge does not reveal", () => {
  assert.deepEqual(step(shown, ctx({ fullscreen: true })).state, hidden)
  assert.deepEqual(step(hidden, ctx({ fullscreen: true, inEdge: true })).state, hidden)
})

test("always stays up, even under edit mode and fullscreen", () => {
  assert.deepEqual(step(shown, ctx({ mode: "always", blocked: true, fullscreen: true })).state, shown)
})

test("edit mode beats an open menu in the other modes", () => {
  assert.deepEqual(step(shown, ctx({ blocked: true, held: true })).state, hidden)
})

test("focus mode hides every mode at once, held or not", () => {
  for (const mode of ["always", "dodge", "autohide"] as const) {
    const c = { mode, overlapped: false, fullscreen: false, blocked: false, focus: true, inEdge: true, inDock: true, held: true }
    assert.deepEqual(step({ visible: true, pending: null }, c), { state: { visible: false, pending: null }, timer: "cancel" })
  }
})
