import { test } from "node:test"
import assert from "node:assert/strict"
import {
  atRest,
  capShapes,
  dropletShape,
  edgesOf,
  highlightInk,
  highlightRect,
  joinShapes,
  rectOfEdges,
  stepDroplet,
  busyFrost,
  contrast,
  lightGlass,
  luminance,
  parseAwwwCache,
  parseAwwwQuery,
  physicalDim,
  settleDelay,
  stepSpring,
  itemHighlight,
  nestedRadius,
  regularGlass,
  surfaceHighlightRect,
  squishRect,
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

const SPEC = { contrast: 4.5, worst: 3, flip: 0.36, lightWorst: 2, base: 0.08, max: 0.3, maxDim: 0.4, inkLight: 1, inkDark: 0.003, tint: 1 }

test("light glass over a dark backdrop: light ink, base tint, no dimming", () => {
  assert.deepEqual(lightGlass(0.02, SPEC), { ink: "light", tint: 0.08, dim: 0 })
})

test("light glass over a bright backdrop flips the content to dark ink, glass stays light", () => {
  assert.deepEqual(lightGlass(0.8, SPEC), { ink: "dark", tint: 0.08, dim: 0 })
})

test("saturated blue and violet keep white content", () => {
  for (const c of [{ r: 0.09, g: 0.44, b: 0.79 }, { r: 0.23, g: 0.18, b: 0.73 }]) {
    assert.equal(lightGlass(luminance(c), SPEC).ink, "light")
  }
  assert.equal(lightGlass(luminance({ r: 0.59, g: 0.81, b: 0.64 }), SPEC).ink, "dark") // pale green
})

test("a pill with one bright end stays clear glass", () => {
  // the right pill over sequoia: violet for most of its width, teal at one end
  assert.equal(lightGlass(0.13, SPEC, 0.044, 0.4).dim, 0)
})

test("mid backdrop: the chosen ink gets just enough help to pass", () => {
  for (let back = 0.1; back <= 0.4; back += 0.01) {
    const g = lightGlass(back, SPEC)
    const y = (back * (1 - g.tint) + g.tint) * (1 - g.dim)
    const ink = g.ink === "light" ? SPEC.inkLight : SPEC.inkDark
    const want = g.ink === "light" ? SPEC.worst : SPEC.contrast
    assert.ok(contrast(ink, y) >= want - 1e-3, `back ${back.toFixed(2)}: ${JSON.stringify(g)}`)
    assert.ok(g.tint <= SPEC.max && g.dim <= SPEC.maxDim)
  }
})

test("a busy backdrop is judged by its worst part, not its mean", () => {
  // stripes: mean 0.5, but dark ink must still read over the black stripes
  const busy = lightGlass(0.5, SPEC, 0, 1)
  assert.equal(busy.ink, "dark")
  assert.ok(contrast(SPEC.inkDark, busy.tint) >= 3 - 1e-3)
  assert.ok(busy.tint > lightGlass(0.5, SPEC).tint)
  // light ink over a dark backdrop with bright specks: dimmed for the specks
  const specks = lightGlass(0.03, SPEC, 0.01, 0.6)
  assert.equal(specks.ink, "light")
  assert.ok(specks.dim > 0)
})

test("only a busy backdrop gets frost, smoothly", () => {
  const B = { from: 0.015, to: 0.1, frost: 3.5 }
  assert.deepEqual(busyFrost(0.004, B), { frost: 0, evens: 0 }) // silk
  assert.deepEqual(busyFrost(-1, B), { frost: 0, evens: 0 }) // no backdrop
  assert.equal(busyFrost(0.4, B).frost, 3.5) // stripes
  const mid = busyFrost(0.05, B).frost
  assert.ok(mid > 0 && mid < 3.5)
  assert.ok(busyFrost(0.0151, B).frost < 0.01)
})

test("tint and dimming cap at their max", () => {
  const strict = { ...SPEC, contrast: 21, worst: 21 }
  assert.equal(lightGlass(0.5, strict).tint, 0.3)
  assert.equal(lightGlass(0.1, strict).dim, 0.4)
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


test("highlightRect: an icon button becomes a circle concentric with its pill", () => {
  const r = highlightRect("item", { x: 100, y: 5, w: 24, h: 40 }, { x: 0, y: 5, w: 400, h: 40 }, 4, 0)
  assert.deepEqual(r, { x: 96, y: 9, w: 32, h: 32 })
})

test("highlightRect: a wide item keeps its width; stays inside the pill", () => {
  const r = highlightRect("item", { x: 2, y: 5, w: 80, h: 40 }, { x: 0, y: 5, w: 400, h: 40 }, 4, 0)
  assert.deepEqual(r, { x: 4, y: 9, w: 80, h: 32 })
  const pip = highlightRect("pip", { x: 10, y: 21, w: 26, h: 8 }, { x: 0, y: 5, w: 400, h: 40 }, 4, 2)
  assert.deepEqual(pip, { x: 8, y: 19, w: 30, h: 12 })
})

test("highlightRect: what reaches past the pill to the screen's corner isn't drawn", () => {
  const pill = { x: 300, y: 5, w: 200, h: 40 }
  const r = highlightRect("item", { x: 412, y: 0, w: 96, h: 50 }, pill, 4, 0)
  assert.deepEqual(r, { x: 408, y: 9, w: 88, h: 32 })
})

test("highlightInk: dark ink on a light accent; raises alpha when short", () => {
  const ink = { light: 1, dark: 0.01 }
  const r = highlightInk(0.01, 0.55, 0.8, ink, 4.5)
  assert.equal(r.ink, "dark")
  assert.ok(r.alpha >= 0.8)
  // over a dark backdrop a weak tint can't carry dark ink: alpha grows until it passes
  const weak = highlightInk(0.01, 0.55, 0.3, ink, 4.5)
  const at = 0.01 * (1 - weak.alpha) + 0.55 * weak.alpha
  const c = weak.ink === "dark" ? (at + 0.05) / (0.01 + 0.05) : (1 + 0.05) / (at + 0.05)
  assert.ok(c >= 4.5 - 1e-3, `contrast ${c}`)
})

test("stepDroplet: stretches on the way, lands exactly, never overshoots", () => {
  let e = edgesOf({ x: 0, y: 0, w: 30, h: 12 })
  const target = { x: 100, y: 0, w: 30, h: 12 }
  let maxW = 0, maxX1 = 0, frames = 0, moving = true
  while (moving && frames < 600) {
    ;({ edges: e, moving } = stepDroplet(e, target, 1000 / 60, 120, 250))
    const r = rectOfEdges(e)
    maxW = Math.max(maxW, r.w)
    maxX1 = Math.max(maxX1, e.x1.x)
    frames++
  }
  assert.ok(!moving, "settles")
  assert.deepEqual(rectOfEdges(e), target)
  assert.ok(maxW > 45, `stretched to ${maxW}`)
  assert.ok(maxX1 <= 130 + 1e-6, "no overshoot")
})

test("dropletShape: thins while stretched, not at rest", () => {
  assert.deepEqual(dropletShape({ x: 0, y: 0, w: 30, h: 12 }, 30), { x: 0, y: 0, w: 30, h: 12 })
  const s = dropletShape({ x: 0, y: 0, w: 60, h: 12 }, 30)
  assert.ok(s.h < 12 && s.h >= 12 * 0.7)
  assert.equal(s.y + s.h / 2, 6)
})

// ---- glass surfaces ----


test("a surface highlight is the item's bounds, kept inside the surface", () => {
  const pill = { x: 0, y: 0, w: 200, h: 100 }
  assert.deepEqual(surfaceHighlightRect({ x: 20, y: 30, w: 50, h: 20 }, pill, 4), { x: 20, y: 30, w: 50, h: 20 })
  assert.deepEqual(surfaceHighlightRect({ x: 0, y: 0, w: 200, h: 30 }, pill, 4), { x: 4, y: 4, w: 192, h: 26 })
  assert.deepEqual(surfaceHighlightRect({ x: 300, y: 0, w: 10, h: 10 }, pill, 4).w, 0)
})

test("nested radius is concentric and at most a capsule", () => {
  assert.equal(nestedRadius(16, 4, { x: 0, y: 0, w: 100, h: 40 }), 12)
  assert.equal(nestedRadius(999, 4, { x: 0, y: 0, w: 100, h: 30 }), 15)
  assert.equal(nestedRadius(2, 4, { x: 0, y: 0, w: 10, h: 10 }), 0)
})

test("item highlight: on beats open beats selected beats hover; press adds", () => {
  const H = { on: 0.8, open: 0.14, hover: 0.1, press: 0.06, selected: 0.12 }
  const f = { on: false, open: false, selected: false, hover: false, pressed: false }
  assert.equal(itemHighlight(f, H), null)
  assert.deepEqual(itemHighlight({ ...f, hover: true }, H), { kind: "hover", accent: false, alpha: 0.1 })
  assert.deepEqual(itemHighlight({ ...f, hover: true, selected: true }, H)?.kind, "selected")
  assert.deepEqual(itemHighlight({ ...f, on: true, open: true, pressed: true }, H), { kind: "on", accent: true, alpha: 0.8600000000000001 })
  assert.equal(itemHighlight({ ...f, pressed: true }, H)?.alpha, 0.16)
})

test("regularGlass matches the old fill's darkness over every backdrop", () => {
  const fill = { v: 0x1f / 255, a: 0.62 }
  const ink = { light: 1, dark: 0.01 }
  for (const hint of [0.01, 0.2, 0.5, 0.9]) {
    const g = regularGlass(hint, fill, ink)
    for (const v of [0, 0.05, 0.3, 1]) {
      const glass = (v * (1 - g.tint) + g.tint) * (1 - g.dim)
      assert.ok(Math.abs(glass - (v * (1 - fill.a) + fill.v * fill.a)) < 1e-9, `hint ${hint}, backdrop ${v}`)
    }
  }
  assert.equal(regularGlass(0.01, fill, ink).ink, "light")
  // a light theme's fill: dark ink over a bright wallpaper
  assert.equal(regularGlass(0.9, { v: 0.9, a: 0.62 }, ink).ink, "dark")
})

test("squishRect: wider and shorter about the centre, never past the surface", () => {
  assert.deepEqual(squishRect({ x: 10, y: 10, w: 100, h: 40 }, 0, 0.05), { x: 10, y: 10, w: 100, h: 40 })
  const r = squishRect({ x: 10, y: 10, w: 100, h: 40 }, 1, 0.05)
  assert.deepEqual(r, { x: 7.5, y: 11, w: 105, h: 38 })
  // a full-width row: the growth is clipped to the surface's inset bounds, the row never shrinks
  const c = squishRect({ x: 4, y: 10, w: 292, h: 40 }, 1, 0.05, { x: 4, y: 4, w: 292, h: 300 })
  assert.equal(c.x, 4)
  assert.equal(c.w, 292)
  assert.equal(c.h, 38)
})

test("joinShapes fuses same-row pills closer than merge", () => {
  const r = (x: number, w: number, y = 5, h = 40) => ({ x, y, w, h })
  const g = joinShapes([r(0, 100), r(100, 50), r(160, 80)], 14)
  assert.equal(g.length, 1)
  assert.deepEqual(g[0].rect, r(0, 240))
  assert.deepEqual(g[0].members, [0, 1, 2])
})

test("joinShapes keeps far, off-row and solo pills apart", () => {
  const r = (x: number, w: number, y = 5, h = 40) => ({ x, y, w, h })
  assert.equal(joinShapes([r(0, 100), r(114, 50)], 14).length, 2)
  assert.equal(joinShapes([r(0, 100), r(100, 50, 5, 30)], 14).length, 2)
  assert.equal(joinShapes([r(0, 100), r(100, 50)], 14, [false, true]).length, 2)
  const g = joinShapes([r(300, 50), r(0, 100), r(100, 50)], 14)
  assert.deepEqual(g.map((x) => x.members), [[0], [1, 2]])
})

test("capShapes keeps order, and drops rejected shapes first past the limit", () => {
  const even = (n: number) => n % 2 === 0
  assert.deepEqual(capShapes([1, 2, 3], 3, even), [1, 2, 3])
  assert.deepEqual(capShapes([1, 2, 3, 4], 3, even), [1, 2, 4])
  assert.deepEqual(capShapes([2, 4, 6, 8], 3, even), [2, 4, 6])
})
