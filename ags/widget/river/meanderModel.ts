// Meander (river.pill), the pure part: a short stretch of river. The white stem is the voice; the coloured courses
// behind it are where it was a moment ago. `step` moves it, `scene` says what to draw, Water.ts draws it.
// From the approved prototype (~/Projects/river/prototype/directions/meander.js): its look and motion are the spec,
// so change a number only with the user.

import { clamp01 } from "../../service/values.ts"
import type { View } from "./riverModel.ts"

const LEN = 196 // px, the river while it listens
const N = 48 // points along it
const M = 64 // points along each bank
const AMP = 10.5 // px, how far the stem swings at full voice
const TRAVEL = 850 // ms for the voice to run from the source to the mouth
const IDLE = 0.17 // the swing that is left in silence: calm water, never a dead line
const MOUTH = 20 // px of river after the last word, so the water visibly runs on past it
const GAP = 10 // px between two words, and of ground beyond both ends
const PIECE = 20 // ms of audio per level
const HISTORY = 120 // levels kept: more than the oldest course looks back on the longest river
/** of the voice: less than this moves the water by a pixel at most */
export const QUIET = 0.1
const NOTE = 56 // px a note takes besides its text

export type RGB = readonly [number, number, number]
export type XY = [number, number]
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as RGB
export const WATER = {
  ground: rgb("#10211f"), rim: rgb("#f3f1e8"), white: rgb("#f7f5ee"), ochre: rgb("#e6b64c"), rust: rgb("#e8785a"),
  silt: rgb("#5a3a32"), ink: rgb("#ffffff"),
  // newest old course first: the oldest is closest to the ground
  old: ["#d59a90", "#c4603e", "#c29c3f", "#6c915c", "#2f7567"].map(rgb),
}
const { white: WHITE, ochre: OCHRE, rust: RUST, ink: INK } = WATER

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
/** 0 at a, 1 at b, soft at both; a may be above b */
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const mix = (a: RGB, b: RGB, t: number): RGB =>
  t <= 0 ? a : [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as unknown as RGB

/** A damped spring: it starts from where it is and how fast it is going, so anything can interrupt it.
 *  `w` is its speed (rad/s), `z` its damping (1: no overshoot) */
export class Spring {
  x: number
  t: number
  v = 0
  w = 20
  z = 1
  constructor(x = 0) {
    this.x = this.t = x
  }
  to(t: number, w: number, z = 1) {
    this.t = t
    this.w = w
    this.z = z
  }
  jump(x: number) {
    this.x = this.t = x
    this.v = 0
  }
  get still() {
    return Math.abs(this.t - this.x) < 0.002 && Math.abs(this.v) < 0.02
  }
  step(s: number) {
    if (this.x === this.t && this.v === 0) return this.x
    const n = Math.ceil(s / 0.004), h = s / n
    for (let i = 0; i < n; i++) {
      this.v += (this.w * this.w * (this.t - this.x) - 2 * this.z * this.w * this.v) * h
      this.x += this.v * h
    }
    return this.x
  }
}

/** why it goes: the text is in, Esc, nobody spoke, or a note has been read */
export type Reason = "done" | "cancel" | "empty" | "note"
export type At = { x: number; y: number; align: "left" | "center" | "right" }
export type Fill = { points: XY[]; colour: RGB; alpha: number }
export type Letter = { c: string; x: number; y: number; angle: number; alpha: number; colour: RGB }
export type Scene = {
  alpha: number
  bank: XY[]
  /** back to front */
  water: Fill[]
  /** the live course: in two parts when words were lost. `turn`: from upstream it is changing colour, up to `edge` */
  stem: { parts: XY[][]; colour: RGB; turn: { colour: RGB; edge: number; from: number; to: number } | null }
  /** a mark in the gap of a broken line */
  cut: { x: number; y: number } | null
  drops: { x: number; y: number; rx: number; ry: number }[]
  ring: { x: number; y: number; r: number; alpha: number } | null
  /** where words may show, and the letters on the water */
  clip: { x1: number; x2: number; y: number }
  letters: Letter[]
  note: { icon: string; text: string; alert: boolean; x: number; y: number; alpha: number } | null
}

type Word = { on: Spring; off: Spring; colour: RGB; text: string; clock: boolean }
type Said = { key: string; colour: RGB; text: string; clock: boolean }
type Course = { pts: XY[]; w: number[] }
type Note = Extract<View, { kind: "note" }>

const TRAITS = ["head", "tail", "amp", "old", "pool", "noteW", "ext", "hands", "backup", "rust", "shift", "sink", "thick", "late"] as const
type Trait = (typeof TRAITS)[number]
type Traits = { [K in Trait]: Spring }

/** the width of `text` as it is drawn */
export type Measure = (text: string) => number
/** digits in equal slots, so a running time holds still */
const slot = (c: string, measure: Measure) => measure(c === ":" ? ":" : "0")
const clockWidth = (text: string, measure: Measure) => [...text].reduce((n, c) => n + slot(c, measure), 0)

/** the words that ride on the water, upstream first */
function said(v: View): Said[] {
  if (v.kind === "note") return []
  const out: Said[] = []
  if (v.kind === "wait" && v.text) out.push({ key: v.text, colour: INK, text: v.text, clock: false })
  else if (v.backup) out.push({ key: "Deepgram", colour: OCHRE, text: "Deepgram", clock: false })
  if (v.kind === "listen" && v.time) out.push({ key: "time", colour: INK, text: v.time, clock: true })
  return out
}
const extent = (words: Said[], measure: Measure) =>
  words.length ? words.reduce((n, w) => n + GAP + (w.clock ? clockWidth(w.text, measure) : measure(w.text)), MOUTH - GAP) : 0
/** with words on it there is less open water, so the whole stays small */
const lengthFor = (ext: number) => LEN - Math.min(56, ext * 0.45) + ext

/** how wide it will be with this on it, px */
export const breadth = (v: View, measure: Measure) =>
  v.kind === "note" ? measure(v.text) + NOTE : lengthFor(extent(said(v), measure)) + 2 * GAP

export class Meander {
  private life = new Spring(0)
  private is = Object.fromEntries(TRAITS.map((k) => [k, new Spring(0)])) as Traits
  private veil = new Spring(1) // 0 while it changes places
  private words = new Map<string, Word>()
  private hist: number[] = []
  private soft: number[] = [] // the levels, a little smoothed, so syllables flow into each other
  private len = LEN
  private since = 0 // ms since the last level
  private live = 0
  private lvl = 0
  private phase = 0
  private age = 9 // s since the key
  private waited = 0 // ms
  private exit = 0 // s since it began to pour out
  private v: View | null = null
  private note: Note | null = null
  private out: Reason | null = null
  private readonly measure: Measure
  private readonly calm: () => boolean

  /** `calm`: animations are off, so nothing travels */
  constructor(measure: Measure, calm: () => boolean) {
    this.measure = measure
    this.calm = calm
  }

  get visible() {
    return this.life.x > 0.01 || this.life.t > 0
  }

  /** how often it has to be drawn: every frame, every second one while the water only drifts, or not at all */
  get pace(): "full" | "half" | "still" {
    const is = this.is
    if (!this.visible) return "still"
    if (!this.v || this.age < 1 || !this.life.still || !this.veil.still) return "full"
    if (TRAITS.some((k) => !is[k].still)) return "full"
    for (const w of this.words.values()) if (!w.on.still || !w.off.still) return "full"
    if (this.v.kind === "note") return "still"
    if (this.v.kind === "wait") return this.calm() ? "still" : "full"
    return this.live < QUIET && this.soft.every((l) => l < QUIET) ? "half" : "full"
  }

  /** the key: it flicks the water */
  press() {
    const is = this.is
    if (this.life.x < 0.05) {
      // the first frame already shows water: a drop at the source
      for (const k of TRAITS) if (k !== "noteW") is[k].jump(0)
      is.head.jump(0.2)
      for (const k of ["amp", "old", "thick"] as const) is[k].jump(1)
      this.words.clear()
      this.life.jump(1)
      this.hist = []
      this.soft = []
      this.live = 0
      this.v = null
      this.phase = 3.9
    }
    this.age = 0
    this.revive()
  }

  private revive() {
    const is = this.is
    this.out = null
    this.exit = 0
    this.life.to(1, 45)
    is.head.to(1, 19)
    is.tail.to(0, 26)
    is.thick.to(1, 30)
    for (const k of ["rust", "shift", "sink"] as const) is[k].to(0, 30)
  }

  /** one 20 ms piece of the voice, 0..1 */
  level(l: number) {
    const h = this.hist
    h.push(l)
    this.soft.push(0)
    if (h.length > HISTORY) {
      h.shift()
      this.soft.shift()
    }
    // the new one is a neighbour of the three before it
    const n = h.length, get = (i: number) => h[clamp(i, 0, n - 1)]
    for (let i = Math.max(0, n - 4); i < n; i++)
      this.soft[i] = (get(i - 3) + 2 * get(i - 2) + 3 * get(i) + 2 * get(i + 2) + get(i + 3)) / 9
    this.since = 0
    this.lvl = l
  }

  show(v: View) {
    const is = this.is
    if (this.life.x < 0.05) this.press()
    if (this.out) this.revive()
    if (v.kind === "wait" && this.v?.kind !== "wait") this.waited = 0
    if (v.kind === "note") {
      // it came with the key (a password field): it arrives as the pool it is, not as a river that has to turn into one
      if (this.age < 0.03 && !this.v) {
        is.head.jump(1)
        is.amp.jump(0)
        is.old.jump(0)
        is.pool.jump(0.6)
        is.noteW.jump(this.measure(v.text) + NOTE)
      }
      this.note = v
    }
    this.v = v
  }

  leave(reason: Reason) {
    if (!this.v) return
    const is = this.is
    this.out = reason
    this.v = null
    this.exit = 0
    if (this.calm()) {
      if (reason === "cancel") is.rust.jump(1)
      return this.life.to(0, reason === "cancel" ? 16 : 30)
    }
    if (reason === "done") {
      // it pours out of its mouth: the source end runs after the other, the white first and the colours behind
      for (const k of ["amp", "late", "hands"] as const) is[k].to(0, 30)
    } else if (reason === "cancel") {
      // it is sucked back into the source and turns rust
      is.head.to(0, 15)
      is.rust.to(1, 60)
      is.shift.to(-10, 14)
      is.sink.to(5, 16)
      is.hands.to(0, 30) // not in the prototype: the ring stayed behind alone
      this.life.to(0, 9)
    } else if (reason === "empty") {
      // nothing was said: the water settles and draws together
      is.head.to(0.5, 13)
      is.tail.to(0.5, 13)
      is.thick.to(0, 14)
      is.amp.to(0, 20)
      is.old.to(0, 20)
      is.hands.to(0, 30)
      this.life.to(0, 12)
    } else {
      is.sink.to(6, 18)
      this.life.to(0, 16)
    }
  }

  /** fades it out where it is, and in again: it never travels across the screen */
  veiled(on: boolean) {
    if (this.calm()) this.veil.jump(on ? 0 : 1)
    else this.veil.to(on ? 0 : 1, 30)
  }

  /** gone at once */
  vanish() {
    this.life.jump(0)
    this.out = this.v = null
    this.veil.jump(1)
  }

  /** the level `ago` ms back */
  private past(ago: number) {
    const h = this.soft, n = h.length, at = n - 1 - (ago - this.since) / PIECE
    if (at <= -1 || n === 0) return 0
    if (at >= n - 1) return this.since < 70 ? h[n - 1] : 0
    const i = Math.floor(at), a = i < 0 ? 0 : h[i]
    return a + (h[i + 1] - a) * (at - i)
  }

  step(ms: number) {
    if (!this.visible) return
    const s = ms / 1000, v = this.v, is = this.is, calm = this.calm()
    this.age += s
    this.since += ms
    const hear = v?.kind === "listen" ? this.lvl : 0
    this.live += (hear - this.live) * (1 - Math.exp(-s / (hear > this.live ? 0.03 : 0.14)))
    if (!calm) this.phase += s * 6.283 * (0.42 + 1.25 * this.live + (v?.kind === "wait" ? 1.4 : 0))

    if (v) {
      const listen = v.kind === "listen", wait = v.kind === "wait"
      if (wait) this.waited += ms
      is.amp.to(listen ? 1 : 0, wait ? 22 : 18)
      is.old.to(listen ? 1 : 0, wait ? 8 : 18) // the old loops linger while the new channel cuts straight
      is.pool.to(v.kind === "note" ? 1 : 0, 24)
      if (v.kind === "note") {
        const w = this.measure(v.text) + NOTE
        if (is.pool.x < 0.05) is.noteW.jump(w)
        is.noteW.to(w, 24)
      }
      // still no text: the water starts to move again under the word
      is.late.to(wait && v.text ? 1 : 0, 9)
      this.say(said(v))
      is.hands.to(listen && v.time ? 1 : 0, 22, 0.8)
      is.backup.to(v.kind !== "note" && v.backup ? 1 : 0, 9)
    }
    if (this.out === "done" && !calm) {
      this.exit += s
      this.waited += ms
      const gone = this.pourAt(0)
      is.tail.jump(gone)
      is.shift.jump(24 * gone)
      if (this.exit > 0.17) this.life.to(0, 30)
    }
    this.life.step(s)
    this.veil.step(s)
    for (const k of TRAITS) is[k].step(s)
    for (const [key, o] of this.words)
      if (o.on.step(s) < 0.01 && !o.on.t) this.words.delete(key)
      else o.off.step(s)
    if (!calm) return
    for (const k of TRAITS) if (k !== "rust") is[k].jump(is[k].t)
    for (const o of this.words.values()) {
      o.on.jump(o.on.t)
      o.off.jump(o.off.t)
    }
  }

  /** each word has its place from the mouth; a new one is carried in, an old one off */
  private say(list: Said[]) {
    let off = MOUTH
    const keep = new Set<string>()
    for (const { key, colour, text, clock } of list.slice().reverse()) {
      off += clock ? clockWidth(text, this.measure) : this.measure(text)
      let o = this.words.get(key)
      if (!o) this.words.set(key, (o = { on: new Spring(0), off: new Spring(off), colour, text, clock }))
      o.text = text
      o.on.to(1, 9)
      o.off.to(off, 22)
      keep.add(key)
      off += GAP
    }
    for (const [key, o] of this.words) if (!keep.has(key)) o.on.to(0, 45)
    this.is.ext.to(list.length ? off - GAP : 0, 22)
  }

  /** how much the water at `d` px carries words, 0..1: there it runs lower, with the letters on its surface */
  private carries(d: number) {
    const ext = Math.max(0, this.is.ext.x), from = this.len - ext
    if (ext <= 8) return 0
    return smooth(8, 40, ext) * smooth(from - 44, from - 8, d) * smooth(this.len + 14, this.len - MOUTH - 6, d)
  }

  /** how much of course `k` has poured out, 0..1 */
  private pourAt(k: number) {
    return clamp01((this.exit - 0.008 - 0.018 * k) / 0.17) ** 1.5
  }

  /** where the swelling is that shoots down the straightened channel while River types */
  private surge() {
    return this.calm() ? 0.5 : (((this.waited / 1000) * 2.5 + 0.12) % 1.4) - 0.12
  }

  /** the six courses as points and widths; 0 is the live one */
  private courses(x0: number, cy: number): Course[] {
    const is = this.is, calm = this.calm(), head = is.head.x, tail = is.tail.x
    const amp = clamp(is.amp.x, 0, 1.2), old = clamp01(is.old.x), thick = clamp01(is.thick.x)
    const flick = calm ? 0 : Math.exp(-this.age / 0.3)
    const out: Course[] = [], room = smooth(8, 40, is.ext.x), late = clamp01(is.late.x)
    const pouring = this.out === "done" && !calm, surging = !calm && (this.v?.kind === "wait" || pouring)
    for (let k = 0; k <= 5; k++) {
      const pts: XY[] = [], w: number[] = [], gone = pouring ? this.pourAt(k) : tail, back = pouring ? this.pourAt(0) : tail
      for (let j = 0; j < N; j++) {
        const u = j / (N - 1), d = u * this.len, along = d / LEN, end = (this.len - d) / LEN, ago = along * TRAVEL + k * 75
        let lv = this.live
        if (!calm) {
          lv = this.past(ago)
          if (k) lv = Math.max(lv, 0.8 * this.past(ago + 150), 0.55 * this.past(ago + 320))
          else lv = 0.6 * lv + 0.4 * this.live * (1 - 0.7 * u)
        }
        // a pulse from the key runs down the river, each older course a little behind
        const pulse = flick * Math.exp(-((u - (this.age - k * 0.022) * 3.4) ** 2) / 0.05)
        const trail = 1 + 0.12 * k
        const swing = Math.min(1.3, (IDLE * trail + lv * (1 + 0.11 * k)) * (k ? old : amp) + 0.34 * late * trail + 1.05 * pulse)
        const th = 6.283 * 1.6 * along - this.phase + 0.46 * k
        const env = smooth(0, 0.15, along) * smooth(0, lerp(0.34, 0.12, room), end)
        const wave = Math.sin(th + 0.45 * Math.sin(th)), q = this.carries(d)
        // under words it swings less but never stops, and the colours open downwards, away from the letters
        const under = 7 + (calm ? 0 : (1.7 + 2.2 * swing) * wave) + k * (0.5 + 1.1 * Math.min(1, swing))
        pts.push([x0 + d, cy + lerp(AMP * env * swing * wave, under, q)])
        // sharp at the source and the mouth, and wherever the water has not reached or has left
        const ends = smooth(0, 0.1, along) * smooth(0, lerp(0.2, 0.08, room), end) * smooth(gone - 0.001, gone + 0.12, u) * smooth(head + 0.001, head - 0.12, u)
        const size = !k ? 2.7 + 2.7 * Math.min(1, lv * amp + pulse)
          : pouring ? 0 : (0.7 + 3.9 * Math.min(1, swing)) * (0.35 + 0.65 * Math.max(old, flick, 0.8 * late))
        let width = size * ends * thick
        // the colours ride the surge, each a little behind: white leads, teal trails
        if (surging) {
          const bump = (k ? 7.4 - 0.35 * k : 6.4) * Math.exp(-((u - (this.surge() - 0.06 * k)) ** 2) / (k ? 0.004 : 0.007))
          width = Math.max(width, bump * smooth(back, back + 0.06, u) * smooth(0, 0.06, u) * smooth(1, 0.9, u))
        }
        w.push(width)
      }
      out.push({ pts, w })
    }
    return out
  }

  private noteX(at: At) {
    const w = this.is.noteW.x
    return at.align === "right" ? at.x - w : at.align === "left" ? at.x : at.x - w / 2
  }

  /** the dark ground under the water: it hugs what is there and ends in points */
  private bank(courses: Course[], x0: number, cy: number, at: At) {
    const is = this.is, head = is.head.x, shift = is.shift.x, pool = clamp01(is.pool.x), thick = clamp01(is.thick.x)
    const last = this.out === "done" && !this.calm() ? this.pourAt(1) : is.tail.x
    const a = x0 + Math.min(last, head) * this.len - 6, b = Math.max(a + 12, x0 + head * this.len + 6)
    let top: number[] = [], bot: number[] = []
    for (let j = 0; j < M; j++) {
      const x = lerp(a, b, j / (M - 1)), f = clamp01((x - x0) / this.len) * (N - 1), i = Math.min(N - 2, Math.floor(f)), t = f - i
      let lo = 1e9, hi = -1e9
      courses.forEach((c, k) => {
        const y = lerp(c.pts[i][1], c.pts[i + 1][1], t), h = lerp(c.w[i], c.w[i + 1], t) / 2
        if (k && h < 0.2) return
        const pad = k ? 4.6 * Math.min(1, h) : 5.6 * (0.4 + 0.6 * thick)
        lo = Math.min(lo, y - h - pad)
        hi = Math.max(hi, y + h + pad)
      })
      // it rises over the letters that ride on it
      const y = lerp(courses[0].pts[i][1], courses[0].pts[i + 1][1], t)
      top.push(lerp(lo, Math.min(lo, y - 20), this.carries(clamp(x - x0, 0, this.len))))
      bot.push(hi)
    }
    const calmed = (r: number[]) =>
      r.map((_, j) => (r[Math.max(0, j - 2)] + r[Math.max(0, j - 1)] + r[j] + r[Math.min(M - 1, j + 1)] + r[Math.min(M - 1, j + 2)]) / 5)
    for (let pass = 0; pass < 3; pass++) [top, bot] = [calmed(top), calmed(bot)]
    // a note: the water spreads into a still pool that fits the words, its banks not quite straight
    const na = this.noteX(at) - shift, nb = na + is.noteW.x
    const x1 = lerp(a, na, pool), x2 = lerp(b, nb, pool), up: XY[] = [], down: XY[] = []
    for (let j = 0; j < M; j++) {
      const q = j / (M - 1)
      // more points where the ends curve
      const x = lerp(x1, x2, q < 0.2 ? q * q * 2.5 : q > 0.8 ? 1 - (1 - q) * (1 - q) * 2.5 : 0.1 + ((q - 0.2) / 0.6) * 0.8)
      const s = clamp01((x - x1) / Math.max(1, x2 - x1)) * (M - 1), i = Math.min(M - 2, Math.floor(s)), t = s - i
      const lo = lerp(lerp(top[i], top[i + 1], t), cy - 19 + 1.5 * Math.sin(q * 8.2 + 0.6), pool)
      const hi = lerp(lerp(bot[i], bot[i + 1], t), cy + 17 + 1.5 * Math.sin(q * 7.1 + 3.4), pool)
      const mid = (lo + hi) / 2, half = (hi - lo) / 2
      // a point at each end of the river; round where the words are
      const tip = (d: number) => 0.12 + 0.88 * Math.sin(1.5708 * clamp01(d / 24)) ** 0.85
      const round = (d: number) => 1 - (16 / Math.max(1, half)) * (1 - Math.sqrt(1 - (1 - clamp01(d / 16)) ** 2))
      const h = half * Math.max(0, Math.min(lerp(tip(x - x1), round(x - x1), pool), lerp(tip(x2 - x), round(x2 - x), pool)))
      up.push([x + shift, mid - h])
      down.push([x + shift, mid + h])
    }
    return { points: up.concat(down.reverse()), x1: x1 + shift, x2: x2 + shift }
  }

  /** a word on the water: every letter floats at its own height and leans with the surface under it */
  private ride(o: Word, x0: number, stem: Course, alpha: number, rust: number): Letter[] {
    const is = this.is, calm = this.calm(), on = clamp01(o.on.x), coming = o.on.t > 0, out: Letter[] = []
    const head = is.head.x, gone = this.out === "done" && !calm ? this.pourAt(0) : is.tail.x
    const along = (d: number, i: (n: number) => number) => {
      const f = clamp01(d / this.len) * (N - 1), n = Math.min(N - 2, Math.floor(f))
      return lerp(i(n), i(n + 1), f - n)
    }
    const y = (d: number) => along(d, (n) => stem.pts[n][1])
    const colour = rust > 0.01 ? mix(o.colour, RUST, rust) : o.colour, start = this.len - o.off.x
    let slots = 0
    for (let i = 0; i < o.text.length; i++) {
      const c = o.text[i], w = o.clock ? slot(c, this.measure) : this.measure(c)
      const left = o.clock ? slots : this.measure(o.text.slice(0, i + 1)) - w // kerned as the whole word is
      slots += w
      // one letter after the other surfaces a little upstream and drifts into place; going, they drift on
      const here = calm || !coming ? on : smooth(0.12 + 0.045 * i, 0.12 + 0.045 * i + 0.5, on)
      const d = start + left + w / 2 + (coming ? -9 : 12) * (1 - here), u = d / this.len
      // the water takes them along when it pours out or is pulled back
      const wet = smooth(gone - 0.02, gone + 0.05, u) * smooth(head * 1.15 + 0.02, head * 1.15 - 0.08, u)
      const a = alpha * here * wet
      if (a < 0.01) continue
      const lift = calm ? 1.6 : along(d, (n) => stem.w[n]) / 2
      const angle = Math.atan((y(d + 5) - y(d - 5)) / 10) * 0.9
      out.push({ c, x: x0 + d, y: y(d) - lift - 7.8 + 5 * (1 - here), angle, alpha: a, colour })
    }
    return out
  }

  /** what to draw with its lowest edge at `at`, or null */
  scene(at: At): Scene | null {
    const life = clamp01(this.life.x) * clamp01(this.veil.x)
    if (life < 0.01) return null
    const is = this.is, pool = clamp01(is.pool.x), rust = clamp01(is.rust.x), thick = clamp01(is.thick.x)
    this.len = lengthFor(Math.max(0, is.ext.x))
    const x0 = at.align === "right" ? at.x - this.len - GAP : at.align === "left" ? at.x + GAP : at.x - this.len / 2
    const cy = at.y - 22 + is.sink.x, from = x0 + is.shift.x
    const courses = this.courses(from, cy), stem = courses[0]
    const bank = this.bank(courses, x0, cy, at)

    const water: Fill[] = [], wet = 1 - smooth(0, 0.55, pool)
    if (wet > 0.01)
      for (let k = 5; k >= 1; k--)
        water.push({ points: ribbon(courses[k].pts, courses[k].w), colour: mix(WATER.old[k - 1], WATER.silt, rust), alpha: life * wet })

    // the live course; in a note it straightens into the line under the words
    const alert = this.note?.alert ?? false, na = this.noteX(at) + 15, nb = this.noteX(at) + is.noteW.x - 15
    const pts = stem.pts.map(([x, y], j): XY => [lerp(x, lerp(na, nb, j / (N - 1)), pool), lerp(y, cy + 9.5, pool)])
    const w = stem.w.map((v, j) => lerp(v, 1.8 * smooth(0, 0.08, j / (N - 1)) * smooth(1, 0.92, j / (N - 1)), pool))
    const colour = rust > 0.01 ? mix(WHITE, RUST, rust) : mix(WHITE, alert ? RUST : WHITE, pool)
    // Deepgram: the water changes colour from upstream down
    const b = clamp01(is.backup.x)
    const turn = b > 0.01 && pool < 0.5 ? { colour: mix(OCHRE, RUST, rust), edge: b * 1.25, from: x0, to: x0 + this.len } : null
    let parts: XY[][], cut: Scene["cut"] = null
    if (alert && pool > 0.5) {
      // words were lost: the line is broken
      const gap = Math.round((9 * smooth(0.5, 1, pool)) / ((nb - na) / N)), mid = N / 2
      parts = [ribbon(pts, w, 0, mid - gap), ribbon(pts, w, mid + gap, N - 1)]
      cut = { x: (na + nb) / 2, y: cy + 9.5 }
    } else parts = [ribbon(pts, w)]

    const drops: Scene["drops"] = [], head = is.head.x
    // the drop that leads the water in
    if (!this.out && head < 0.93 && pool < 0.1) {
      const f = clamp01(head - 0.07) * (N - 1), i = Math.min(N - 2, Math.floor(f)), [p, q] = [stem.pts[i], stem.pts[i + 1]]
      const r = 2.8 * (1 - smooth(0.55, 0.93, head)) + 0.5
      drops.push({ x: lerp(p[0], q[0], f - i), y: lerp(p[1], q[1], f - i), rx: r, ry: r })
    }
    // sent: a last drop flies on from the mouth
    if (this.out === "done" && !this.calm()) {
      const q = clamp01((this.exit - 0.09) / 0.2)
      if (q > 0 && q < 1)
        drops.push({ x: x0 + this.len - 8 + 46 * (1 - (1 - q) ** 2), y: stem.pts[N - 1][1], rx: 5.5 * (1 - q) + 0.5, ry: 2.6 * (1 - q) + 0.3 })
    }

    // hands-free: a station ring on the river, the key held for you
    let ring: Scene["ring"] = null
    if (is.hands.x > 0.02 && pool < 0.5) {
      const [x, y] = stem.pts[Math.round(0.1 * (N - 1))]
      ring = { x, y, r: 4.6 * is.hands.x, alpha: life * clamp01(is.hands.x) * thick * (1 - smooth(0, 0.12, is.tail.x)) }
    }

    const letters = pool < 0.5 ? [...this.words.values()].flatMap((o) => this.ride(o, from, stem, life * (1 - pool * 2) * thick, rust)) : []
    const n = this.note
    return {
      alpha: life, bank: bank.points, water, stem: { parts, colour, turn }, cut, drops, ring, letters,
      clip: { x1: bank.x1, x2: Math.max(bank.x1, bank.x2 - 3), y: cy },
      note: pool > 0.3 && n ? { icon: n.icon, text: n.text, alert: n.alert, x: this.noteX(at) + 16, y: cy, alpha: life * smooth(0.4, 0.95, pool) } : null,
    }
  }
}

/** the outline of a course from point `from` to `to` */
function ribbon(pts: XY[], w: number[], from = 0, to = pts.length - 1): XY[] {
  const up: XY[] = [], down: XY[] = []
  for (let i = from; i <= to; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, h = w[i] / 2
    up.push([pts[i][0] - (dy / d) * h, pts[i][1] + (dx / d) * h])
    down.push([pts[i][0] + (dy / d) * h, pts[i][1] - (dx / d) * h])
  }
  return up.concat(down.reverse())
}
