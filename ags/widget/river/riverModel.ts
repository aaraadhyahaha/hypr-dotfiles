// River's pill (river.pill), the pure part: what it shows, how loud the voice is, and where it may be.
// From the approved prototype (~/Projects/river/prototype/model.js); the numbers were tuned there.

import { clamp01 } from "../../service/values.ts"

// ---- what River says (one JSON line each, ~/Projects/river/src/pill.rs) ----------------------------------

export type Box = { x: number; y: number; w: number; h: number }
type Four = [number, number, number, number]

export type Message =
  | { t: "start" }
  | { t: "listen"; ms: number; hands: boolean; backup: boolean; muted: boolean }
  | { t: "stop"; words?: boolean } // the key has ended the listening; "wait" follows once the audio's tail is in
  | { t: "wait"; backup: boolean; words?: boolean } // `words`: whether any have been heard yet
  | { t: "end" }
  | { t: "level"; db: number | null }
  | { t: "place"; screen: [number, number]; win: Four | null; caret: Four | null; pointer: [number, number] }
  | { t: "note"; icon: string; text: string; alert: boolean; empty?: boolean } // `empty`: nothing was said

export type View =
  | { kind: "listen"; time: string; backup: boolean } // `time` is empty while the key is held
  | { kind: "wait"; text: string; backup: boolean } // `text` is empty unless the wait is long
  | { kind: "note"; icon: string; text: string; alert: boolean }

type Listening = { on: "listen"; from: number; hands: boolean; backup: boolean; muted: boolean }
// `words` as River last said it, `early`: the key has said so, River's "wait" hasn't yet
type Waiting = { on: "wait"; from: number; backup: boolean; muted: boolean; words?: boolean; early: boolean }
export type State = {
  now: Listening | Waiting | null
  note: { icon: string; text: string; alert: boolean; empty: boolean; until: number } | null
}

export const IDLE: State = { now: null, note: null }

/** how long a note stays, ms: time to notice it, and to read it */
export const noteTime = (text: string) => 1400 + 45 * text.length
/** ms of waiting after which it gets a word. The key was let go 0.2 s before the wait begins */
export const LATE = 580
const TAIL = 220 // ms River goes on recording after the key: "stop" comes this long before "wait"

/** `at` and every other time here: ms on one clock */
export function step(s: State, m: Message, at: number): State {
  switch (m.t) {
    case "start":
      return IDLE // speaking again: what was said about the last one is over
    case "listen":
      return { ...s, now: { on: "listen", from: at - m.ms, hands: m.hands, backup: m.backup, muted: m.muted } }
    case "stop": {
      // a muted mic goes on saying so
      if (s.now?.on !== "listen") return s
      const { backup, muted } = s.now
      return { ...s, now: { on: "wait", from: at + TAIL, backup, muted, words: m.words, early: true } }
    }
    case "wait": {
      const was = s.now?.on === "wait" ? s.now : null
      const muted = s.now?.muted ?? false
      return { ...s, now: { on: "wait", from: was?.from ?? at, backup: m.backup, muted, words: m.words ?? was?.words, early: false } }
    }
    case "end":
      return { ...s, now: null }
    case "note":
      return { ...s, note: { icon: m.icon, text: m.text, alert: m.alert, empty: m.empty ?? false, until: at + noteTime(m.text) } }
    default:
      return s
  }
}

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

/**
 * What the pill shows, or null for no pill. `voiced`: the meter has seen someone speak in this dictation.
 * Without a voice and without words there is nothing to wait for: the pill goes at the key, and River's
 * "nothing heard" isn't brought back for it. It claims nothing, and text that comes after all brings it back.
 */
export function view({ now, note }: State, at: number, voiced = true): View | null {
  // a note about nothing is news only to someone who spoke, and never while the next one is being said
  if (note && at < note.until && !(note.empty && (!voiced || now?.on === "listen")))
    return { kind: "note", icon: note.icon, text: note.text, alert: note.alert }
  if (!now) return null
  if (now.muted) return { kind: "note", icon: "mic_off", text: "The mic is muted", alert: true }
  if (now.on === "listen") return { kind: "listen", time: now.hands ? clock(at - now.from) : "", backup: now.backup }
  if (!voiced && (now.words === false || (now.words === undefined && now.early))) return null
  // "Finishing" promises text: only when there is some, or (River not saying) someone spoke
  const text = at - now.from >= LATE && (now.words ?? voiced) ? "Finishing" : ""
  return { kind: "wait", text, backup: now.backup }
}

// ---- how wide it is -----------------------------------------------------------------------------------------
const RIVER = { listen: 138, spare: 104, wait: 56 } // px: `spare` makes room for the other engine's name
const NOTE = 138 // the least a note or a word takes, so a short one isn't a stub

/** how much of the pill's inside is river, and the least it is wide without one */
export function widths(v: View): { river: number; least: number } {
  if (v.kind === "note" || (v.kind === "wait" && v.text)) return { river: 0, least: NOTE }
  if (v.kind === "wait") return { river: RIVER.wait, least: 0 }
  return { river: v.backup ? RIVER.spare : RIVER.listen, least: 0 }
}

// ---- level: how far the voice is above the room, 0..1 ----------------------------------------------------
// With a fan on, the room is only about 11 dB below the voice, so a plain meter would sit half full all the time.
// The floor follows the quiet gaps: down fast, up slowly, and quickly once it is clearly wrong (a fan came on,
// the mic was turned up). The top follows the voice, so a quiet room or another mic volume fills the pill the same way.
// someone spoke: this many pieces this loud, in all. A key's click is one or two
const VOICE = { over: 0.4, pieces: 8 }
const LEVEL = { gate: 5, span: 8, floorDown: 0.12, floorUp: 0.03, lost: 75, catchUp: 0.3, topDown: 0.04, rise: 0.6, fall: 0.3, curve: 0.55 }

export function meter(floor: number | null = null) {
  let top: number | null = null
  let shown = 0
  let above = 0
  let spoke = 0
  let sound = false
  return {
    /** one 20 ms piece of audio, in dB below full scale; null is digital silence */
    push(db: number | null): number {
      if (db === null) return (shown = 0)
      sound = true
      floor ??= db
      above = db < floor + LEVEL.gate ? 0 : above + 1
      floor += db < floor ? (db - floor) * LEVEL.floorDown : above > LEVEL.lost ? LEVEL.catchUp : LEVEL.floorUp
      const from = floor + LEVEL.gate
      top = Math.max(top === null ? from + LEVEL.span : top - LEVEL.topDown, db, from + LEVEL.span)
      const v = clamp01((db - from) / (top - from)) ** LEVEL.curve
      shown += (v - shown) * (v > shown ? LEVEL.rise : LEVEL.fall)
      if (shown > VOICE.over) spoke++
      return shown
    },
    /** whether someone spoke. A mic that gives nothing can't say no: River says what is wrong with it next */
    get voiced() {
      return !sound || spoke >= VOICE.pieces
    },
    /** kept for the next dictation, so its first word is measured against the right room */
    get floor() {
      return floor
    },
  }
}

// ---- the river: the last second and a half of the voice, as half its height along the pill -----------------
export const PIECE = 20 // ms of audio per level
const SPEED = 80 // px a second
const HALF = 11 // px, half the river at full voice
const THREAD = 1 // px, half of it in silence
const STEP = (SPEED * PIECE) / 1000
// syllables flow into each other instead of making beads
const KERNEL = [1, 3, 5, 6, 5, 3, 1]

/** how many levels a river `w` px wide can show */
export const history = (w: number) => Math.ceil(w / STEP) + KERNEL.length

/** its upper edge from the right end (now) to the left, as [x, half height]. `late`: ms since the last level came */
export function river(levels: number[], w: number, late: number): [number, number][] {
  const n = levels.length
  const soft = (i: number) => KERNEL.reduce((sum, k, j) => sum + k * (levels[Math.min(n - 1, i + j - 3)] ?? 0), 0) / 24
  // between two levels it keeps running, so it doesn't step at 50 Hz
  const drift = clamp01(late / PIECE) * STEP
  const points: [number, number][] = []
  for (let x = w + STEP, i = n - 1; x > -STEP; x -= STEP, i--) {
    const px = Math.min(w, x - drift)
    const half = THREAD + (HALF - THREAD) * soft(i)
    const cap = Math.min(1, (w - px) / half) // the running end is a half circle
    points.push([px, half * Math.sqrt(1 - (1 - cap) ** 2)])
  }
  return points
}

// ---- dodging -----------------------------------------------------------------------------------------------
export const SIZE = { h: 34, edge: 24, bar: 28 }
// what covering it costs. The text being written matters most; the pointer only breaks ties
const COST = { text: 100, menu: 90, toast: 80, pointer: 40 }
const NEAR = 10 // px kept free around each of them
const REST = 700 // ms the pill stays put after a move, whatever happens

export type Spot = "bottom" | "top" | "bottom-right" | "bottom-left" | "top-left" | "top-right"
export type Thing = Box & { kind: keyof typeof COST }
const ORDER: Spot[] = ["bottom", "top", "bottom-right", "bottom-left", "top-left", "top-right"]

/** the six places for a pill `w` wide. The bottom ones ride above the dock, like the volume display, which they never
 *  reach: it sits 100 px above the dock */
export function spots(screen: { w: number; h: number }, w: number, dockInset = 0): Record<Spot, Box> {
  const top = SIZE.bar + SIZE.edge
  const bottom = screen.h - dockInset - SIZE.edge - SIZE.h
  const mid = Math.round((screen.w - w) / 2)
  const right = screen.w - SIZE.edge - w
  const at = (x: number, y: number) => ({ x, y, w, h: SIZE.h })
  return {
    bottom: at(mid, bottom), top: at(mid, top),
    "bottom-left": at(SIZE.edge, bottom), "bottom-right": at(right, bottom),
    "top-left": at(SIZE.edge, top), "top-right": at(right, top),
  }
}

export const hits = (a: Box, b: Box, pad = NEAR) =>
  a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad

const cost = (spot: Box, things: Thing[]) => things.reduce((n, t) => n + (hits(spot, t) ? COST[t.kind] : 0), 0)

/**
 * Where the pill goes. `now` is its spot (null when it isn't shown yet), `since` how long it has been there, in ms.
 * It leaves only when something reaches it and another spot is better, and never goes back by itself:
 * the order only counts when it appears.
 */
export function place(now: Spot | null, since: number, places: Record<Spot, Box>, things: Thing[]): Spot {
  const costs = Object.fromEntries(ORDER.map((s) => [s, cost(places[s], things)])) as Record<Spot, number>
  if (now && (costs[now] === 0 || since < REST)) return now
  const best = ORDER.reduce((a, b) => (costs[b] < costs[a] ? b : a))
  return now && costs[best] >= costs[now] ? now : best
}

/**
 * What the text being written covers: its line across the window and the two below it, because it grows that way.
 * An unknown caret (a new Chrome or Electron field) counts as the bottom of the window, where chat fields and prompts are.
 */
export function writing(screen: { w: number; h: number }, win: Box | null, caret: Box | null): Thing[] {
  // a launcher or a note has the keyboard, and the window behind it says nothing about its width
  if (caret && !(win && hits(win, caret, 0))) win = { x: 0, y: 0, ...screen }
  if (!win) return []
  if (!caret) return [{ kind: "text", x: win.x, y: win.y + win.h * 0.7, w: win.w, h: win.h * 0.3 }]
  return [{ kind: "text", x: win.x, y: caret.y, w: win.w, h: Math.max(caret.h, Math.min(caret.h * 3, win.y + win.h - caret.y)) }]
}

export const box = (r: Four | null): Box | null => r && { x: r[0], y: r[1], w: r[2], h: r[3] }
