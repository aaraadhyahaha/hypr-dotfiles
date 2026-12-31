import { test } from "node:test"
import assert from "node:assert/strict"
import { breadth, Meander, WATER, type At, type Scene } from "./meanderModel.ts"
import type { View } from "./riverModel.ts"

const measure = (text: string) => text.length * 7.5
const at: At = { x: 240, y: 60, align: "center" }
const listen: View = { kind: "listen", time: "", backup: false }
const hands: View = { kind: "listen", time: "0:07", backup: true }
const wait: View = { kind: "wait", text: "", backup: false }
const note: View = { kind: "note", icon: "wifi_off", text: "No internet. Nothing was typed", alert: true }

function river(calm = false) {
  const m = new Meander(measure, () => calm)
  let t = 0
  /** `ms` on, with a voice this loud; the last scene */
  const run = (ms: number, voice: number | null = null) => {
    for (const end = t + ms; t < end; t += 1000 / 60) {
      if (voice !== null && Math.floor(t / 20) !== Math.floor((t - 1000 / 60) / 20)) m.level(voice)
      m.step(1000 / 60)
    }
    return m.scene(at)
  }
  return { m, run }
}
const xs = (s: Scene) => s.bank.map((p) => p[0])
const ys = (s: Scene) => s.bank.map((p) => p[1])
const swing = (s: Scene) => Math.max(...s.stem.parts[0].map((p) => p[1])) - Math.min(...s.stem.parts[0].map((p) => p[1]))

test("the first frame at the key already shows water, and nothing is drawn before it", () => {
  const { m } = river()
  assert.equal(m.scene(at), null)
  assert.equal(m.pace, "still")
  m.press()
  m.show(listen)
  const s = m.scene(at)!
  assert.equal(s.alpha, 1)
  assert.equal(s.drops.length, 1)
})

test("a voice swings it, silence leaves a drift that needs half the frames", () => {
  const { m, run } = river()
  m.show(listen)
  const loud = swing(run(1500, 1)!)
  assert.equal(m.pace, "full")
  const quiet = swing(run(3000, 0)!)
  assert.ok(loud > 14 && quiet < 8 && quiet > 2, `${loud} ${quiet}`)
  assert.equal(m.pace, "half")
  m.level(0.8)
  assert.equal(m.pace, "full")
})

test("words float on water that goes on moving, and it runs on past them", () => {
  const { m, run } = river()
  m.show(hands)
  const a = run(2500, 0)!, b = run(200, 0)!
  assert.equal(a.letters.map((l) => l.c).join(""), "0:07Deepgram")
  assert.deepEqual(a.letters[4].colour, WATER.ochre)
  assert.ok(a.letters.some((l, i) => Math.abs(l.y - b.letters[i].y) > 0.3))
  assert.ok(a.letters.some((l) => l.angle !== 0))
  assert.ok(Math.max(...a.stem.parts[0].map((p) => p[0])) > a.letters[3].x + 15)
})

test("it stays in its window, and as wide as the places are chosen for", () => {
  for (const align of ["left", "center", "right"] as const) {
    const { m, run } = river()
    for (const v of [listen, hands, wait, { ...wait, text: "Finishing" } as View, note]) {
      m.show(v)
      for (let i = 0; i < 90; i++) {
        run(33, i % 20 < 12 ? 1 : 0)
        const s = m.scene({ ...at, x: { left: 24, center: 240, right: 456 }[align], align })!
        assert.ok(Math.min(...ys(s)) > 0 && Math.max(...ys(s)) < 76, `${v.kind} ${Math.min(...ys(s))} ${Math.max(...ys(s))}`)
        if (i > 60) assert.ok(Math.max(...xs(s)) - Math.min(...xs(s)) <= breadth(v, measure) + 1, v.kind)
      }
    }
  }
})

test("a note comes to rest and is drawn no more; lost words break its line", () => {
  const { m, run } = river()
  m.show(note)
  const s = run(1500)!
  assert.equal(m.pace, "still")
  assert.equal(s.stem.parts.length, 2)
  assert.ok(s.cut && s.note?.alert)
})

test("every way of leaving ends, also in the middle of arriving or of changing places", () => {
  for (const calm of [false, true])
    for (const why of ["done", "cancel", "empty", "note"] as const)
      for (const after of [20, 1500]) {
        const { m, run } = river(calm)
        m.show(why === "note" ? note : listen)
        run(after, 0.6)
        m.veiled(true)
        m.leave(why)
        run(1200)
        assert.equal(m.visible, false, `${why} ${after}`)
        assert.equal(m.pace, "still")
      }
})

test("the key in the middle of leaving brings it back from where it is", () => {
  const { m, run } = river()
  m.show(listen)
  run(1000, 0.7)
  m.leave("done")
  run(100)
  m.press()
  m.show(listen)
  assert.ok(run(1000, 0.5)!.alpha > 0.99)
})

test("changing places: gone in 0.2 s, back in the next", () => {
  const { m, run } = river()
  m.show(listen)
  run(1000, 0.7)
  m.veiled(true)
  run(200, 0.7)
  assert.ok((m.scene(at)?.alpha ?? 0) < 0.03)
  m.veiled(false)
  assert.ok(run(300, 0.7)!.alpha > 0.99)
})
