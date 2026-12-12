import { test } from "node:test"
import assert from "node:assert/strict"
import { strips } from "./genieModel.ts"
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
