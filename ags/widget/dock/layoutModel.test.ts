import { test } from "node:test"
import assert from "node:assert/strict"
import { envelope, fitIconSize, hitTest, layout, metricsFor, pixelRect, toAxes, toRect, type Slot } from "./layoutModel.ts"

const S = 48
const LEN = 1920
const M = 1.5
const slots: Slot[] = ["a", "b", "c", "d", "e", "f"].map((key) => ({ key }))
slots.splice(4, 0, { key: "sep", sep: true })
const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`)
const rest = layout(slots, S, LEN)
const centre = (i: number) => rest.items[i].start + rest.items[i].size / 2

test("the resting body is centred and items are one gap apart", () => {
  near((rest.start + rest.end) / 2, LEN / 2)
  for (let i = 1; i < rest.items.length; i++)
    near(rest.items[i].start - (rest.items[i - 1].start + rest.items[i - 1].size), metricsFor(S).gap)
  near(rest.items[0].start - rest.start, metricsFor(S).pad)
})

test("zero strength is exactly the resting layout", () => {
  assert.deepEqual(layout(slots, S, LEN, centre(2), 0, M), rest)
})

test("the item under the pointer reaches full magnification, separators never scale", () => {
  const l = layout(slots, S, LEN, centre(2), 1, M)
  near(l.items[2].scale, M)
  near(l.items[2].size, S * M)
  assert.equal(l.items[4].scale, 1)
  assert.ok(l.items[1].scale > l.items[0].scale && l.items[0].scale >= 1)
})

test("the point under the pointer stays under it", () => {
  const g = metricsFor(S).gap
  for (const [i, f] of [[0, 0.1], [2, 0.5], [3, 0.9], [6, 0.3]] as const) {
    const pointer = rest.items[i].start - g / 2 + f * (rest.items[i].size + g)
    const it = layout(slots, S, LEN, pointer, 1, M).items[i]
    near(it.start - g / 2 + f * (it.size + g), pointer, 1e-6)
  }
})

test("sweeping the pointer never makes an icon jump", () => {
  let prev = layout(slots, S, LEN, rest.start - 200, 1, M)
  for (let x = rest.start - 199; x <= rest.end + 200; x++) {
    const next = layout(slots, S, LEN, x, 1, M)
    next.items.forEach((it, i) => {
      assert.ok(Math.abs(it.start - prev.items[i].start) <= 3, `start jumped at ${x}`)
      assert.ok(Math.abs(it.size - prev.items[i].size) <= 1, `size jumped at ${x}`)
    })
    prev = next
  }
})

test("a slot with no presence takes no room", () => {
  const without = layout(slots, S, LEN)
  const extra = layout([...slots.slice(0, 3), { key: "new", presence: 0 }, ...slots.slice(3)], S, LEN)
  near(extra.start, without.start)
  near(extra.end, without.end)
  near(extra.items[4].start, without.items[3].start)
})

test("hit testing covers each item and nothing outside", () => {
  rest.items.forEach((_, i) => assert.equal(hitTest(rest, centre(i)), i))
  assert.equal(hitTest(rest, rest.start - 20), -1)
  assert.equal(hitTest(rest, rest.end + 20), -1)
})

test("icons shrink only when the dock would not fit", () => {
  assert.equal(fitIconSize(slots, 48, LEN, M), 48)
  const many: Slot[] = Array.from({ length: 40 }, (_, i) => ({ key: `k${i}` }))
  const s = fitIconSize(many, 48, 1280, M)
  assert.ok(s < 48 && s % 2 === 0)
  const l = layout(many, s, 1280)
  assert.ok(l.end - l.start <= 1280)
})

test("the surface is tall enough for a magnified or bouncing icon", () => {
  assert.ok(envelope(48, 2) >= 6 + 6 + 96)
  assert.ok(envelope(48, 1) >= 6 + 6 + 72)
})

test("axis mapping round-trips for every edge", () => {
  for (const pos of ["bottom", "left", "right"] as const) {
    const r = toRect(pos, 200, 400, 30, 10, 48, 48)
    const a = toAxes(pos, 200, 400, r.x + r.w / 2, r.y + r.h / 2)
    near(a.main, 54)
    near(a.cross, 34)
  }
})

test("pixelRect lands on whole physical pixels and keeps one baseline", () => {
  const whole = (v: number) => assert.ok(Math.abs(v - Math.round(v)) < 1e-6, `${v} is not whole`)
  for (const scale of [1, 1.2, 1.25, 1.5]) {
    for (const position of ["bottom", "left", "right"] as const) {
      const edges = [48, 53.3, 61.7, 72].map((s) => {
        const { rect, px } = pixelRect(position, toRect(position, 1600, 900, 101.3, 12, s, s), scale)
        for (const v of [rect.x, rect.y, rect.w]) whole(v * scale)
        assert.equal(Math.round(rect.w * scale), px)
        assert.ok(Math.abs(px - s * scale) <= 0.5)
        return Math.round((position === "bottom" ? rect.y + rect.h : position === "right" ? rect.x + rect.w : rect.x) * scale)
      })
      assert.equal(new Set(edges).size, 1)
    }
  }
})

test("a grown item keeps its centre, its neighbours make room, and it never adds to the magnification", () => {
  const grown = slots.map((s, i) => (i === 2 ? { ...s, grow: 1.25 } : s))
  const l = layout(grown, S, LEN)
  near(l.items[2].size, S * 1.25)
  near(l.items[2].start + l.items[2].size / 2, centre(2))
  near(l.items[1].start, rest.items[1].start - S * 0.125)
  near(l.items[3].start, rest.items[3].start + S * 0.125)
  near(l.start, rest.start - S * 0.125)
  near(l.end, rest.end + S * 0.125)
  assert.deepEqual(layout(grown, S, LEN, centre(2), 1, M), layout(slots, S, LEN, centre(2), 1, M))
})
