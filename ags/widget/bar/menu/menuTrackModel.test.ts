import { test } from "node:test"
import assert from "node:assert/strict"
import {
  aiming, hitTest, moveDoes, nextRow, nextTitle, placeMenu, placeSub, pressDoes, releaseDoes, rowIds, sameRows, scrollTo, typedRow,
  type Hit, type Level, type Pick,
} from "./menuTrackModel.ts"
import type { Row } from "./types.ts"

const bar = { height: 28, titles: [{ id: "logo", x: 0, w: 40 }, { id: "app", x: 40, w: 50 }] }
const box = (x: number, y: number, w: number, rows: number): Level => ({
  box: { x, y, w, h: rows * 24 + 10 },
  view: { x: x + 5, y: y + 5, w: w - 10, h: rows * 24 },
  rows: Array.from({ length: rows }, (_, i) => ({ x: x + 5, y: y + 5 + i * 24, w: w - 10, h: 24 })),
})
const menu = box(40, 28, 200, 4), sub = box(237, 52, 200, 6)
const pick = (text = "", off = false, sub = false): Pick => ({ text, off, sub })
const picks = [[pick("One"), pick("Two", false, true), pick("Three", true), pick("Four")], Array.from({ length: 6 }, () => pick("s"))]

test("hitTest: titles, the bar, rows, the padding, outside", () => {
  assert.deepEqual(hitTest(0, 0, bar, [menu]), { at: "title", id: "logo" })
  assert.deepEqual(hitTest(40, 27, bar, []), { at: "title", id: "app" })
  assert.deepEqual(hitTest(90, 10, bar, [menu]), { at: "bar" })
  assert.deepEqual(hitTest(60, 33, bar, [menu]), { at: "row", depth: 0, row: 0 })
  assert.deepEqual(hitTest(60, 30, bar, [menu]), { at: "menu", depth: 0 })
  assert.deepEqual(hitTest(600, 300, bar, [menu]), { at: "out" })
  assert.deepEqual(hitTest(60, -5, bar, [menu]), { at: "out" }) // the monitor above, with a button held
})

test("hitTest: the submenu lies over its menu, and a row scrolled away can't be hit", () => {
  assert.deepEqual(hitTest(238, 80, bar, [menu, sub]), { at: "menu", depth: 1 })
  assert.deepEqual(hitTest(250, 60, bar, [menu, sub]), { at: "row", depth: 1, row: 0 })
  const scrolled = { ...menu, rows: menu.rows.map((r) => ({ ...r, y: r.y - 24 })) }
  assert.deepEqual(hitTest(60, 30, bar, [scrolled]), { at: "menu", depth: 0 })
  assert.deepEqual(hitTest(60, 40, bar, [scrolled]), { at: "row", depth: 0, row: 1 })
})

test("aiming: inside the triangle to either side", () => {
  const from = { x: 100, y: 65 }
  assert.ok(aiming(from, 150, 90, sub.box))
  assert.ok(!aiming(from, 90, 90, sub.box)) // away
  assert.ok(!aiming(from, 105, 120, sub.box)) // too steep
  const left = { x: 20, y: 52, w: 60, h: 150 }
  assert.ok(aiming({ x: 200, y: 65 }, 150, 80, left))
  assert.ok(!aiming({ x: 200, y: 65 }, 210, 80, left))
  assert.ok(!aiming(null, 150, 90, sub.box) && !aiming(from, 150, 90, null))
})

test("moveDoes", () => {
  const s = { sel: 1, sub: sub.box, aim: { x: 100, y: 65 }, picks }
  const at = (x: number, y: number, over = s) => moveDoes(hitTest(x, y, bar, over.sub ? [menu, sub] : [menu]), x, y, over)
  assert.deepEqual(at(10, 10), { do: "title", id: "logo" })
  assert.deepEqual(at(150, 90), { do: "wait" }) // over row 3, but on the way
  assert.deepEqual(at(150, 90, { ...s, aim: null as never }), { do: "row", row: -1, opens: false }) // stalled on a dimmed row
  assert.deepEqual(at(100, 40), { do: "row", row: 0, opens: false }) // up, away from it
  assert.deepEqual(at(120, 66), { do: "row", row: 1, opens: true }) // still on its own row
  assert.deepEqual(at(300, 60), { do: "subrow", row: 0 })
  assert.deepEqual(at(700, 500), { do: "none" }) // outside: the submenu stays
  assert.deepEqual(at(700, 500, { ...s, sub: null as never }), { do: "row", row: -1, opens: false })
})

test("press: a title opens, closes or acts; outside closes; a row waits for the release", () => {
  const t: Hit = { at: "title", id: "app" }
  assert.equal(pressDoes(t, null, true), "open")
  assert.equal(pressDoes(t, "logo", true), "open")
  assert.equal(pressDoes(t, "app", true), "close")
  assert.equal(pressDoes(t, null, false), "press")
  assert.equal(pressDoes({ at: "out" }, "app", false), "close")
  assert.equal(pressDoes({ at: "bar" }, "app", false), "close")
  assert.equal(pressDoes({ at: "bar" }, null, false), "none")
  assert.equal(pressDoes({ at: "row", depth: 0, row: 1 }, "app", false), "none")
})

test("release: picks a row, stays on a title, a dimmed row or a submenu's row, closes anywhere else", () => {
  assert.equal(releaseDoes({ at: "row", depth: 0, row: 0 }, picks), "pick")
  assert.equal(releaseDoes({ at: "row", depth: 1, row: 5 }, picks), "pick")
  assert.equal(releaseDoes({ at: "row", depth: 0, row: 1 }, picks), "stay")
  assert.equal(releaseDoes({ at: "row", depth: 0, row: 2 }, picks), "stay")
  assert.equal(releaseDoes({ at: "menu", depth: 0 }, picks), "stay")
  assert.equal(releaseDoes({ at: "title", id: "app" }, picks), "stay")
  assert.equal(releaseDoes({ at: "bar" }, picks), "close")
  assert.equal(releaseDoes({ at: "out" }, picks), "close")
})

test("nextRow skips dimmed rows and wraps", () => {
  const p = picks[0]
  assert.equal(nextRow(p, -1, 1), 0)
  assert.equal(nextRow(p, -1, -1), 3)
  assert.equal(nextRow(p, 1, 1), 3)
  assert.equal(nextRow(p, 3, 1), 0)
  assert.equal(nextRow(p, 0, -1), 3)
  assert.equal(nextRow(p, p.length, -1), 3) // End
  assert.equal(nextRow([{ off: true }], -1, 1), -1)
  assert.equal(nextRow([], -1, -1), -1)
})

test("typedRow: the first row that starts so, dimmed ones aside", () => {
  assert.equal(typedRow(picks[0], "t"), 1)
  assert.equal(typedRow(picks[0], "TW"), 1)
  assert.equal(typedRow(picks[0], "th"), -1)
})

test("nextTitle skips what can't open and wraps", () => {
  const t = [{ id: "a", can: true }, { id: "b", can: false }, { id: "c", can: true }]
  assert.equal(nextTitle(t, "a", 1), "c")
  assert.equal(nextTitle(t, "a", -1), "c")
  assert.equal(nextTitle(t, "c", 1), "a")
  assert.equal(nextTitle([{ id: "a", can: true }, { id: "b", can: false }], "a", 1), "a")
  assert.equal(nextTitle(t, "gone", 1), "gone")
})

test("placeMenu: the shared edge, the screen's sides, too tall, whole device pixels", () => {
  const scr = { w: 1920, h: 1080, top: 28, edge: 4, scale: 1 }
  assert.deepEqual(placeMenu({ x: 40, w: 50 }, "left", { w: 200, h: 300 }, scr), { x: 40, y: 28, w: 200, h: 300 })
  assert.equal(placeMenu({ x: 0, w: 40 }, "left", { w: 200, h: 300 }, scr).x, 4)
  assert.equal(placeMenu({ x: 1700, w: 40 }, "right", { w: 200, h: 300 }, scr).x, 1540)
  assert.equal(placeMenu({ x: 1880, w: 40 }, "right", { w: 200, h: 300 }, scr).x, 1716)
  assert.equal(placeMenu({ x: 40, w: 50 }, "left", { w: 200, h: 3000 }, scr).h, 1048)
  for (const scale of [1, 1.2, 1.25, 1.5])
    for (const x of [41, 42, 43]) {
      const at = placeMenu({ x, w: 50 }, "left", { w: 200, h: 300 }, { ...scr, scale })
      assert.ok(Math.abs(at.x * scale - Math.round(at.x * scale)) < 1e-9 && Math.abs(at.x - x) <= 0.5)
    }
})

test("placeSub: level with its row, flips, stays above the bottom", () => {
  const scr = { w: 1920, h: 1080, top: 28, edge: 4, scale: 1 }
  const at = (m: typeof menu.box, top: number, h = 150) => placeSub(m, top, { w: 200, h }, scr, 5, 3)
  assert.deepEqual(at(menu.box, 57), { x: 237, y: 52, w: 200, h: 150 })
  assert.equal(at({ ...menu.box, x: 1700 }, 57).x, 1503)
  assert.equal(at(menu.box, 1000).y, 926)
  assert.equal(at(menu.box, 57, 5000).y, 28)
})

test("scrollTo: only as far as the row needs; the ends show all", () => {
  const row = (top: number, first = false, last = false) => ({ top, h: 24, first, last })
  assert.equal(scrollTo(row(100), 0, 200, 600), 0)
  assert.equal(scrollTo(row(190), 0, 200, 600), 14)
  assert.equal(scrollTo(row(50), 120, 200, 600), 50)
  assert.equal(scrollTo(row(20, true), 120, 200, 600), 0)
  assert.equal(scrollTo(row(560, false, true), 0, 200, 600), 400)
  assert.equal(scrollTo(row(60), 0, 200, 100), 0)
})

test("sameRows: what is drawn, not what it does", () => {
  const item = (o = {}): Row => ({ kind: "item", text: "Wi-Fi", act: () => {}, ...o })
  assert.ok(sameRows([item(), { kind: "sep" }], [item(), { kind: "sep" }]))
  assert.ok(!sameRows([item()], [item({ off: true })]))
  assert.ok(!sameRows([item({ on: false })], [item()])) // checkable takes the icon column
  assert.ok(!sameRows([item()], [item({ sub: () => [] })]))
  assert.ok(!sameRows([item()], [item(), item()]))
  assert.ok(!sameRows([{ kind: "note", text: "a" }], [{ kind: "note", text: "b" }]))
})

test("rowIds: a repeated text is its own row", () => {
  assert.deepEqual(rowIds([{ text: "a" }, { text: "a" }, { text: "b", id: "x" }]), ["a", "a\n1", "x"])
})
