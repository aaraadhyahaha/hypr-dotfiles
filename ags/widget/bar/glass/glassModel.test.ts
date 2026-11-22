import { test } from "node:test"
import assert from "node:assert/strict"
import {
  adaptiveTint,
  atRest,
  contrast,
  luminance,
  parseAwwwCache,
  parseAwwwQuery,
  physicalDim,
  settleDelay,
  stepSpring,
} from "./glassModel.ts"

test("parseAwwwQuery reads awww 0.12 output (empty namespace prefix)", () => {
  const q = parseAwwwQuery(
    ": eDP-1: 1600x900, scale: 1.2, currently displaying: image: /home/u/Pictures/a b.jpg\n" +
      ": HDMI-A-1: 2560x1440, scale: 1, currently displaying: color: 000000\n",
  )
  assert.deepEqual(q, [
    { name: "eDP-1", width: 1600, height: 900, scale: 1.2, image: "/home/u/Pictures/a b.jpg" },
    { name: "HDMI-A-1", width: 2560, height: 1440, scale: 1, image: null },
  ])
})

test("physicalDim matches awww's 120ths rounding", () => {
  assert.deepEqual(physicalDim(1600, 900, 1.2), [1920, 1080])
  assert.deepEqual(physicalDim(1280, 800, 2), [2560, 1600])
  assert.deepEqual(physicalDim(1707, 960, 1.5), [2561, 1440]) // (1707*180+60)/120 = 2561
})

test("parseAwwwCache picks the default namespace entry", () => {
  const c = parseAwwwCache("\0crop:center\0Lanczos3\0/w/a.jpg")
  assert.deepEqual(c, { resize: "crop", gravity: "center", filter: "Lanczos3", image: "/w/a.jpg" })
  const two = parseAwwwCache("other\0fit\0Nearest\0/w/b.png\0\0no\0Bilinear\0/w/c.png")
  assert.deepEqual(two, { resize: "no", gravity: "center", filter: "Bilinear", image: "/w/c.png" })
  assert.equal(parseAwwwCache("garbage"), null)
})

test("luminance and contrast follow WCAG", () => {
  assert.equal(luminance({ r: 1, g: 1, b: 1 }), 1)
  assert.equal(luminance({ r: 0, g: 0, b: 0 }), 0)
  assert.equal(Math.round(contrast(1, 0)), 21)
})

const REG = { contrast: 4.5, base: 0.32, max: 0.82 }
const CLEAR = { contrast: 4.5, base: 0.06, max: 0.12, maxDim: 0.55 }

test("regular tint stays at base over a dark backdrop with light text", () => {
  assert.deepEqual(adaptiveTint(0.02, 0.85, 0.01, REG, false), { tint: 0.32, dim: 0 })
})

test("regular tint grows over a bright backdrop until the text passes", () => {
  const { tint } = adaptiveTint(0.7, 0.85, 0.01, REG, false)
  assert.ok(tint > 0.32 && tint <= 0.82)
  const y = 0.7 * (1 - tint) + 0.01 * tint
  assert.ok(contrast(0.85, y) >= 4.5 - 1e-3)
  assert.ok(contrast(0.85, 0.7 * (1 - (tint - 0.01)) + 0.01 * (tint - 0.01)) < 4.5) // least such tint
})

test("regular tint caps at max when nothing passes", () => {
  assert.equal(adaptiveTint(1, 0.85, 0.9, REG, false).tint, 0.82)
})

test("clear keeps the tint minimal and dims only over bright backdrops", () => {
  assert.deepEqual(adaptiveTint(0.02, 0.85, 0.01, CLEAR, true), { tint: 0.06, dim: 0 })
  const bright = adaptiveTint(0.6, 0.85, 0.01, CLEAR, true)
  assert.equal(bright.tint, 0.06)
  assert.ok(bright.dim > 0 && bright.dim <= 0.55)
  // dark text: dimming can't help, so none
  assert.equal(adaptiveTint(0.3, 0.02, 0.9, CLEAR, true).dim, 0)
})

test("a critically damped spring reaches its target without overshoot", () => {
  let s = { x: 0, v: 0 }
  let peak = 0
  for (let t = 0; t < 1000; t += 16.7) {
    s = stepSpring(s, 1, 16.7, 160, 1)
    peak = Math.max(peak, s.x)
  }
  assert.ok(peak <= 1 + 1e-6)
  assert.ok(atRest(s, 1))
})

test("a huge frame gap doesn't explode the spring", () => {
  const s = stepSpring({ x: 0, v: 0 }, 1, 5000, 160, 1)
  assert.ok(Number.isFinite(s.x) && s.x <= 1 + 1e-6)
})

test("settleDelay waits out the rest of the transition", () => {
  assert.equal(settleDelay(0, 1600, 50), 1650)
  assert.equal(settleDelay(1000, 1600, 50), 650)
  assert.equal(settleDelay(5000, 1600, 50), 0)
})
