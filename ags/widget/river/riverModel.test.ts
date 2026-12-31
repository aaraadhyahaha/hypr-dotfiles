import { test } from "node:test"
import assert from "node:assert/strict"
import { box, hits, IDLE, LATE, meter, noteTime, parting, place, SIZE, spots, step, view, writing } from "./riverModel.ts"
import type { Message, Spot, State, Thing } from "./riverModel.ts"

const screen = { w: 1536, h: 864 }
const win = { x: 12, y: 40, w: 1512, h: 812 }
const at = (things: Thing[], now: Spot | null = null, since = Infinity) => place(now, since, spots(screen, 216), things)
const caret = (y: number) => writing(screen, win, { x: 60, y, w: 2, h: 22 })
const listen = (more = {}): Message => ({ t: "listen", ms: 0, hands: false, backup: false, muted: false, ...more })
const run = (...m: [Message, number][]) => m.reduce<State>((s, [x, t]) => step(s, x, t), IDLE)

// loudness of a real recording (dB per 20 ms, fan running): from its start to the end of the first words
const DB = [
  -17.7, -15.8, -15.2, -16.8, -16, -17.5, -16.3, -17.7, -17.2, -18.7, -17.3, -15, -16.1, -16, -15.5, -12.3, -13, -12.9, -10.9,
  -12.9, -11.6, -9.8, -7.6, -7.1, -7.3, -7.3, -9, -8.5, -9.2, -8.5, -7, -5.8, -6, -12.5, -13.7, -16.2, -16.3, -14.1, -6, -4.4,
  -3.6, -3.9, -5, -8.8,
]

test("a dictation: listening, waiting, a word when it takes long, then nothing", () => {
  const s = run([{ t: "start" }, 0], [listen(), 0])
  assert.deepEqual(view(s, 90_000), { kind: "listen", time: "", backup: false })
  const w = step(s, { t: "wait", backup: false }, 1000)
  assert.deepEqual(view(w, 1000), { kind: "wait", text: "", backup: false })
  assert.deepEqual(view(step(w, { t: "wait", backup: true }, 1500), 1000 + LATE), { kind: "wait", text: "Finishing", backup: true })
  assert.equal(view(step(w, { t: "end" }, 1100), 1100), null)
})

// River's order at a key: "stop", then "wait" once the tail is in, then what came of it
const stopped = run([{ t: "start" }, 0], [listen({ hands: true }), 0], [{ t: "stop" }, 2000])
const empty: Message = { t: "note", icon: "mic", text: "No words heard", alert: false, empty: true }

test("the key ends the listening at once, and the word is due when it was before", () => {
  assert.equal(view(stopped, 2000)?.kind, "wait")
  const w = step(stopped, { t: "wait", backup: false, words: true }, 2220)
  assert.equal((view(w, 2220 + LATE - 1) as { text: string }).text, "")
  assert.equal((view(w, 2220 + LATE) as { text: string }).text, "Finishing")
  assert.equal((view(stopped, 2220 + LATE) as { text: string }).text, "Finishing")
})

test("nobody spoke: the pill goes at the key, and no note brings it back", () => {
  assert.equal(view(stopped, 2000, false), null)
  const w = step(stopped, { t: "wait", backup: false, words: false }, 2220)
  assert.equal(view(w, 2220, false), null)
  assert.equal(view(step(step(w, empty, 3500), { t: "end" }, 3500), 3500, false), null)
})

test("words River did hear bring it back, though the meter saw no voice", () => {
  const w = step(stopped, { t: "wait", backup: false, words: false }, 2220)
  const again = step(w, { t: "wait", backup: false, words: true }, 2600)
  assert.equal((view(again, 2220 + LATE, false) as { text: string }).text, "Finishing")
})

test("words River had already heard keep it at the key, though the voice was too quiet for the meter", () => {
  const s = run([{ t: "start" }, 0], [listen(), 0])
  assert.equal(view(step(s, { t: "stop", words: true }, 2000), 2000, false)?.kind, "wait")
  assert.equal(view(step(s, { t: "stop", words: false }, 2000), 2000, false), null)
})

test("someone spoke and nothing came of it: no promise, and the note says so", () => {
  const w = step(stopped, { t: "wait", backup: true, words: false }, 2220)
  assert.deepEqual(view(w, 9000), { kind: "wait", text: "", backup: true })
  assert.equal(view(step(step(w, empty, 3500), { t: "end" }, 3500), 3500)?.kind, "note")
})

test("a River that doesn't say about words: a silent wait promises nothing and keeps the pill", () => {
  const s = run([listen(), 0], [{ t: "wait", backup: false }, 1000])
  assert.deepEqual(view(s, 1000 + LATE, false), { kind: "wait", text: "", backup: false })
  // its note has no flag, so it is said as before
  assert.equal(view(step(s, { t: "note", icon: "mic", text: "No words heard", alert: false }, 2000), 2000, false)?.kind, "note")
})

test("an old dictation's empty note doesn't cover the next one", () => {
  assert.equal(view(run([listen(), 0], [empty, 100]), 100)?.kind, "listen")
})

test("a muted mic says so through the key too", () => {
  const s = run([listen({ muted: true }), 0], [{ t: "stop" }, 500])
  assert.equal(view(s, 500, false)?.kind, "note")
  assert.equal(view(step(s, { t: "wait", backup: false, words: false }, 720), 720, false)?.kind, "note")
})

test("why it goes: Esc while listening, the text while waiting, nobody spoke, or a note was read", () => {
  const listening = run([{ t: "start" }, 0], [listen(), 0]), river = view(listening, 0)!
  assert.equal(parting(river, listening, step(listening, { t: "end" }, 900)), "cancel")
  assert.equal(parting(river, listening, step(listening, { t: "stop", words: false }, 900)), "empty")
  const w = step(stopped, { t: "wait", backup: false, words: true }, 2220)
  assert.equal(parting(view(w, 2220)!, w, step(w, { t: "end" }, 2400)), "done")
  assert.equal(parting(view(w, 2220)!, w, step(w, { t: "end", cancelled: true }, 2400)), "cancel")
  const none = step(w, { t: "wait", backup: false, words: false }, 2220)
  assert.equal(parting(river, none, step(none, { t: "end" }, 2400)), "empty")
  const note = step(w, { t: "note", icon: "lock", text: "x", alert: false }, 2300)
  assert.equal(parting(view(note, 2300)!, note, step(note, { t: "end" }, 2300)), "note")
})

test("the meter knows that someone spoke, and fan noise or a key's click is no one", () => {
  for (const shift of [0, -20]) {
    const m = meter()
    for (let i = 0; i < 250; i++) m.push(-17 + shift + (i % 3) - 1)
    m.push(shift)
    for (let i = 0; i < 50; i++) m.push(-17 + shift + (i % 3) - 1)
    assert.equal(m.voiced, false)
    for (const db of DB) m.push(db + shift)
    assert.equal(m.voiced, true)
  }
})

test("a mic that gives nothing isn't taken for nobody speaking", () => {
  const m = meter(-30)
  assert.equal(m.voiced, true)
  m.push(null)
  assert.equal(m.voiced, true)
  m.push(-30)
  assert.equal(m.voiced, false)
})

test("hands-free shows the time since the key went down", () => {
  const s = run([listen({ ms: 200, hands: true }), 1000])
  assert.equal((view(s, 75_100) as { time: string }).time, "1:14")
})

test("a note stays over what goes on, for as long as it takes to read, and a new dictation ends it", () => {
  const s = run([listen(), 0], [{ t: "note", icon: "lock", text: "River doesn't type passwords", alert: false }, 100], [{ t: "end" }, 100])
  const until = 100 + noteTime("River doesn't type passwords")
  assert.equal(view(s, until - 1)?.kind, "note")
  assert.equal(view(s, until), null)
  assert.equal(view(step(step(s, { t: "start" }, 200), listen(), 200), 200)?.kind, "listen")
})

test("a muted mic says so until it is unmuted", () => {
  const s = run([listen({ muted: true }), 0])
  assert.deepEqual(view(s, 60_000), { kind: "note", icon: "mic_off", text: "The mic is muted", alert: true })
  assert.equal(view(step(s, listen(), 60_000), 60_000)?.kind, "listen")
})

test("fan noise stays flat and speech fills the pill, at either mic level", () => {
  for (const shift of [0, -20]) {
    const m = meter()
    const levels = DB.map((db) => m.push(db + shift))
    assert.ok(Math.max(...levels.slice(0, 15)) < 0.3, `noise ${levels.slice(0, 15)}`)
    assert.ok(Math.max(...levels.slice(20, 33)) > 0.7, `speech ${levels.slice(20, 33)}`)
  }
})

test("a remembered floor that is far too low is corrected within 4 s", () => {
  const m = meter(-38)
  let level = 1
  for (let i = 0; i < 200; i++) level = m.push(-17 + (i % 3) - 1)
  assert.ok(level < 0.05, String(level))
})

test("digital silence is zero", () => assert.equal(meter(-30).push(null), 0))

test("it appears at the bottom when nothing is in the way", () => assert.equal(at([]), "bottom"))

test("a prompt at the bottom of a terminal sends it to the top, one in the middle doesn't", () => {
  assert.equal(at(caret(800)), "top")
  assert.equal(at(caret(400)), "bottom")
})

test("an unknown caret counts as the bottom of the window", () => assert.equal(at(writing(screen, win, null)), "top"))

test("a caret outside the window is another surface's", () => {
  const side = { x: 12, y: 40, w: 400, h: 300 }
  assert.deepEqual(writing(screen, side, { x: 700, y: 700, w: 2, h: 20 }), [{ kind: "text", x: 0, y: 700, w: 1536, h: 60 }])
  assert.deepEqual(writing(screen, null, null), [])
})

test("the dock lifts the bottom spots, and the volume display never meets them", () => {
  for (const inset of [0, 66]) {
    const s = spots(screen, 420, inset).bottom
    assert.equal(s.y + s.h + SIZE.edge + inset, 864)
    assert.ok(!hits(s, { x: 643, y: 864 - inset - 142, w: 250, h: 42 }))
  }
})

test("it doesn't go back when the way is clear, and rests after a move", () => {
  const menu: Thing = { kind: "menu", x: 700, y: 700, w: 200, h: 160 }
  assert.equal(at([menu], "bottom"), "top")
  assert.equal(at([], "top"), "top")
  assert.equal(at([menu], "bottom", 200), "bottom")
})

test("nowhere clear: the least bad spot, and no moving between equals", () => {
  const everywhere: Thing = { kind: "menu", x: 0, y: 0, w: 1536, h: 864 }
  assert.equal(at([everywhere], "top-left"), "top-left")
  assert.equal(at([everywhere, ...caret(800)]), "top")
})

test("boxes from River's lists", () => {
  assert.deepEqual(box([1, 2, 3, 4]), { x: 1, y: 2, w: 3, h: 4 })
  assert.equal(box(null), null)
})
