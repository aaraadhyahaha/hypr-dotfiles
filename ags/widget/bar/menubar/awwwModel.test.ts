import { test } from "node:test"
import assert from "node:assert/strict"
import { parseAwwwCache, parseAwwwQuery, physicalDim, settleDelay } from "./awwwModel.ts"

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

test("settleDelay waits out the rest of the transition", () => {
  assert.equal(settleDelay(0, 1600, 50), 1650)
  assert.equal(settleDelay(1000, 1600, 50), 650)
  assert.equal(settleDelay(5000, 1600, 50), 0)
})
