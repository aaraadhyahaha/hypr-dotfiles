import { test } from "node:test"
import assert from "node:assert/strict"
import { covered, devicePx, funnel, handover, opacityOf, opaqueCorner, ppmHeader, ROW, scaled, shallow, stripCount, strips, type Seen } from "./genieModel.ts"
import type { Rect } from "./types.ts"

const linear = (p: number) => p
const win: Rect = { x: 100, y: 100, w: 800, h: 600 }
const icon: Rect = { x: 900, y: 1000, w: 48, h: 48 }
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≉ ${b}`)
const bounds = (s: ReturnType<typeof strips>) => {
  const x = Math.min(...s.map((p) => p.clip.x))
  const y = Math.min(...s.map((p) => p.clip.y))
  return {
    x, y,
    w: Math.max(...s.map((p) => p.clip.x + p.clip.w)) - x,
    h: Math.max(...s.map((p) => p.clip.y + p.clip.h)) - y,
  }
}

for (const position of ["bottom", "left", "right"] as const) {
  test(`${position}: starts as the window and ends as the icon`, () => {
    for (const [t, want] of [[0, win], [1, icon]] as const) {
      const b = bounds(strips(t, win, icon, 16, position, linear))
      near(b.x, want.x); near(b.y, want.y); near(b.w, want.w); near(b.h, want.h)
    }
    // the texture stays put while nothing has moved
    for (const s of strips(0, win, icon, 16, position, linear)) {
      near(s.tex.x, win.x); near(s.tex.y, win.y); near(s.tex.w, win.w); near(s.tex.h, win.h)
    }
  })
}

test("strips stay joined and the ones nearest the dock lead", () => {
  const s = strips(0.5, win, icon, 16, "bottom", linear)
  for (let i = 1; i < s.length; i++) near(s[i].clip.y, s[i - 1].clip.y + s[i - 1].clip.h)
  assert.ok(s[15].clip.w < s[0].clip.w)
})

test("the side has no corner where a band's turn begins", () => {
  const n = 2000
  for (const t of [0.1, 0.2, 0.3]) {
    const x = strips(t, win, icon, n, "bottom", linear).map((s) => s.clip.x)
    // where the squeeze starts, the slope grows from nothing instead of jumping
    const first = x.findIndex((v) => v > win.x + 1e-9)
    assert.ok(first > 0, `t ${t}: the turn begins inside the window`)
    const steepest = Math.max(...x.slice(1).map((v, i) => Math.abs(v - x[i])))
    assert.ok(x[first + 1] - x[first] < steepest / 10, `t ${t}: ${x[first + 1] - x[first]} of ${steepest}`)
  }
})

test("bands land on device px, stay joined and merge where the side is straight", () => {
  const out = new Float64Array(400 * ROW)
  const tex = new Float64Array(2)
  for (const position of ["bottom", "left", "right"] as const) {
    for (const t of [0, 0.15, 0.5, 0.85, 1]) {
      const count = funnel(out, tex, t, win, icon, 400, position, linear, 1.25)
      for (let i = 0; i < count; i++) {
        const [a0, a1] = out.subarray(i * ROW)
        near(a0 * 1.25, Math.round(a0 * 1.25))
        assert.ok(a1 > a0)
        if (i) near(a0, out[(i - 1) * ROW + 1])
      }
      near(out[0], tex[0])
      near(out[(count - 1) * ROW + 1], tex[0] + tex[1])
    }
    assert.equal(funnel(out, tex, 0, win, icon, 400, position, linear, 1.25), 1) // the window, whole
  }
})

test("a side that runs shallow asks for a path, a steep one does not", () => {
  const out = new Float64Array(400 * ROW)
  const tex = new Float64Array(2)
  const at = (t: number) => shallow(out, funnel(out, tex, t, win, icon, 400, "bottom", linear, 1))
  assert.equal(at(0), false) // the window
  assert.equal(at(0.05), false)
  assert.equal(at(0.6), true)
})

test("steeper pours get more bands, within the cap and two px a band", () => {
  const big: Rect = { x: 0, y: 0, w: 1500, h: 900 }
  const far = stripCount(big, icon, "bottom", 1.25, linear, 600)
  const short = stripCount({ x: 860, y: 100, w: 120, h: 600 }, icon, "bottom", 1.25, linear, 600)
  assert.ok(far > short && short >= 32 && far <= 600, `${far} ${short}`)
  assert.equal(stripCount(big, icon, "bottom", 1.25, linear, 100), 100)
  assert.equal(stripCount({ x: 0, y: 900, w: 900, h: 100 }, { x: 0, y: 900, w: 48, h: 48 }, "bottom", 1, linear, 600), 50)
})

test("the dock's own drawing takes over at the end of the pour only", () => {
  assert.equal(handover(0), 0)
  assert.equal(handover(0.8), 0)
  near(handover(0.9), 0.5)
  assert.equal(handover(1), 1)
})

test("scale lerps one rect and its corners", () => {
  assert.deepEqual(scaled(0, win, icon, 12, 8, linear), { rect: win, radius: 12 })
  assert.deepEqual(scaled(1, win, icon, 12, 8, linear), { rect: icon, radius: 8 })
  assert.equal(scaled(0.5, win, icon, 12, 8, linear).rect.w, 424)
})

test("a window's device px round edge by edge, from its monitor", () => {
  assert.deepEqual(devicePx([12, 62], [750, 790], { x: 0, y: 0 }, 1.25), { x: 15, y: 78, w: 938, h: 987 })
  assert.deepEqual(devicePx([1548, 62], [750, 790], { x: 1536, y: 0 }, 1.25), { x: 15, y: 78, w: 938, h: 987 })
})

test("covered: floating windows lie over tiled ones, the focused one over floating ones", () => {
  const w = (address: string, floating: boolean, focus: number, x = 0): Seen => ({ address, floating, focus, at: [x, 0], size: [100, 100] })
  assert.equal(covered(w("a", false, 0), [w("b", true, 1)]), true)
  assert.equal(covered(w("a", false, 1), [w("b", false, 0)]), false)
  assert.equal(covered(w("a", true, 0), [w("b", true, 1)]), false)
  assert.equal(covered(w("a", true, 1), [w("b", true, 0)]), true)
  assert.equal(covered(w("a", false, 0), [w("b", true, 1, 200)]), false)
})

test("opacity: a rule's override replaces the configured value", () => {
  near(opacityOf(1, false, 0.9), 0.9)
  near(opacityOf(0.92, true, 0.8), 0.92)
})

const png = (type: number, alpha: number, block = 1) => {
  const u32 = (v: number) => [v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255]
  const chunk = (name: string, data: number[]) => [...u32(data.length), ...[...name].map((c) => c.charCodeAt(0)), ...data, 0, 0, 0, 0]
  return Uint8Array.from([
    137, 80, 78, 71, 13, 10, 26, 10,
    ...chunk("IHDR", [...u32(2), ...u32(2), 8, type, 0, 0, 0]),
    ...chunk("IDAT", [0x78, 0x01, block, 18, 0, 237, 255, 1, 10, 20, 30, alpha, 0, 0, 0, 0]),
  ])
}

test("an uncompressed PNG's first pixel says whether it needs its alpha", () => {
  assert.equal(opaqueCorner(png(6, 255)), true)
  assert.equal(opaqueCorner(png(6, 204)), false)
  assert.equal(opaqueCorner(png(2, 0)), true)
  assert.equal(opaqueCorner(png(6, 255, 4)), false) // compressed: unknown
  assert.equal(opaqueCorner(Uint8Array.from([1, 2, 3])), false)
})

test("PPM header", () => {
  const bytes = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)))
  assert.deepEqual(ppmHeader(bytes("P6\n938 988\n255\nxyz")), { w: 938, h: 988, offset: 15 })
  assert.equal(ppmHeader(bytes("P5\n1 1\n255\n")), null)
})
