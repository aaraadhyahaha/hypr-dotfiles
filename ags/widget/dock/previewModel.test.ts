import { test } from "node:test"
import assert from "node:assert/strict"
import { TIMING } from "./configModel.ts"
import { arrange, cardSize, CLOSED, cover, step } from "./previewModel.ts"
import type { PreviewEvent, PreviewState } from "./previewModel.ts"

const hover = (key: string | null, outward = false): PreviewEvent => ({ type: "hover", key, outward })
function run(...events: PreviewEvent[]) {
  let state: PreviewState = CLOSED
  let timer: number | "keep" | "cancel" = "cancel"
  for (const e of events) ({ state, timer } = step(state, e))
  return { state, timer }
}
const fire: PreviewEvent = { type: "fire" }

test("resting on an icon opens its previews, passing over it does not", () => {
  assert.equal(run(hover("a")).timer, TIMING.preview)
  assert.equal(run(hover("a")).state.open, null)
  assert.equal(run(hover("a"), fire).state.open, "a")
  assert.deepEqual(run(hover("a"), hover(null)), { state: CLOSED, timer: "cancel" })
  assert.equal(run(hover("a"), hover("b")).timer, TIMING.preview)
})

test("another icon switches at once, or after a moment when heading out", () => {
  assert.equal(run(hover("a"), fire, hover("b")).state.open, "b")
  const out = run(hover("a"), fire, hover("b", true))
  assert.equal(out.state.open, "a")
  assert.equal(out.timer, TIMING.previewSwitch)
  assert.equal(run(hover("a"), fire, hover("b", true), fire).state.open, "b")
  assert.equal(run(hover("a"), fire, hover("b", true), { type: "enter" }, fire).state.open, "a")
})

test("moving into the popover keeps it, in either order of events", () => {
  for (const es of [[hover(null), { type: "enter" }], [{ type: "enter" }, hover(null)]] as PreviewEvent[][]) {
    const r = run(hover("a"), fire, ...es)
    assert.equal(r.state.open, "a")
    assert.equal(typeof r.timer, "string")
  }
})

test("leaving both closes after a delay, and coming back cancels it", () => {
  const left = run(hover("a"), fire, hover(null))
  assert.equal(left.timer, TIMING.previewClose)
  assert.equal(step(left.state, fire).state.open, null)
  assert.equal(step(left.state, hover("a")).timer, "cancel")
  assert.equal(run(hover("a"), fire, { type: "enter" }, { type: "leave" }).timer, TIMING.previewClose)
})

test("a card that leaves from under the pointer gives it time to come back", () => {
  assert.equal(run(hover("a"), fire, { type: "enter" }, { type: "shrink" }, { type: "leave" }).timer, TIMING.previewShrunk)
})

test("a clicked icon stays quiet until the pointer has left it", () => {
  const clicked = run(hover("a"), fire, { type: "dismiss", key: "a" })
  assert.equal(clicked.state.open, null)
  assert.equal(step(clicked.state, hover("a")).timer, "cancel")
  const away = step(step(clicked.state, hover(null)).state, hover("a"))
  assert.equal(away.timer, TIMING.preview)
})

test("opened from the menu it ignores the pointer", () => {
  const r = run({ type: "show", key: "a" }, hover("b"), { type: "enter" }, { type: "leave" })
  assert.equal(r.state.open, "a")
  assert.equal(r.timer, "keep")
  assert.equal(step(r.state, { type: "dismiss", key: null }).state.open, null)
})

test("cards keep the window's shape within limits", () => {
  assert.deepEqual(cardSize({ w: 1600, h: 1000 }, 180), { w: 288, h: 180 })
  assert.equal(cardSize({ w: 3000, h: 500 }, 180).w, 342)
  assert.equal(cardSize({ w: 100, h: 1000 }, 180).w, 132)
  assert.deepEqual(cover({ w: 100, h: 1000 }, { w: 132, h: 180 }), { w: 132, h: 1320 })
  assert.deepEqual(cover({ w: 0, h: 0 }, { w: 132, h: 180 }), { w: 132, h: 180 })
})

const wins = (n: number) => Array.from({ length: n }, () => ({ w: 1600, h: 1000 }))
const extra = { w: 20, h: 60 }

test("few windows get big cards in one row; many shrink, then wrap", () => {
  const room = { w: 1500, h: 800 }
  assert.deepEqual(arrange(wins(3), room, extra, true).rows, [[0, 1, 2]])
  assert.equal(arrange(wins(3), room, extra, true).sizes[0].h, 180)
  assert.equal(arrange(wins(5), room, extra, true).sizes[0].h, 150)
  const many = arrange(wins(10), room, extra, true)
  assert.equal(many.sizes[0].h, 120)
  assert.deepEqual(many.rows.map((r) => r.length), [5, 5])
})

test("beside a side dock the cards stack", () => {
  const room = { w: 1500, h: 900 }
  assert.deepEqual(arrange(wins(3), room, extra, false).rows, [[0], [1], [2]])
  assert.deepEqual(arrange(wins(8), room, extra, false).rows.map((r) => r.length), [2, 2, 2, 2])
})

test("no room at all still shows every card", () => {
  assert.equal(arrange(wins(40), { w: 300, h: 200 }, extra, true).rows.flat().length, 40)
})
