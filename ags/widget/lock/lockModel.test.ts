import assert from "node:assert/strict"
import { test } from "node:test"
import { LOCK } from "../common/motionTokens.ts"
import { bezier } from "../common/bezier.ts"
import { clockPose, openingBox, verdict } from "./lockModel.ts"

const screen = { w: 1536, h: 864 }, serif = { w: 480, h: 130 }, plain = { w: 36, h: 9 }
const at = (t: number) => clockPose(t, screen, serif, plain)

test("the clock rests centred, in the serif", () => {
  const p = at(0)
  assert.deepEqual([p.x, p.y, p.w, p.h, p.serif, p.plain], [768, 276, 480, 130, 1, 0])
})

test("it lands on the bar's clock, in the bar's face and size", () => {
  const p = at(1)
  assert.equal(p.x + p.w / 2, 1536 - 14)
  assert.ok(Math.abs(p.y - 14) < 1e-9)
  assert.deepEqual([p.w, p.h, p.serif, p.plain], [36, 9, 0, 1])
})

test("the faces change over late, and one is always there", () => {
  assert.equal(at(LOCK.swap).plain, 0)
  for (let t = 0; t <= 1; t += 0.01) assert.ok(at(t).serif + at(t).plain >= 1)
})

test("it never jumps so far in a frame that the eye loses it", () => {
  const ease = bezier(...LOCK.travel), frames = Math.round(LOCK.unlock / (1000 / 60))
  for (let i = 1; i <= frames; i++) {
    const a = at(ease((i - 1) / frames)), b = at(ease(i / frames))
    assert.ok(Math.hypot(b.x - a.x, b.y - a.y) < 56)
  }
})

test("the opening grows from the mark's block to the screen", () => {
  const b = openingBox(0, screen)
  assert.ok(b.w < 70 && Math.abs(b.x + b.w / 2 - 768) < 1e-9)
  assert.deepEqual(openingBox(1, screen), { x: 0, y: 0, w: 1536, h: 864 })
})

test("only status 0 opens", () => {
  assert.equal(verdict(0, "").kind, "open")
  for (const s of [1, 2, 3, 127, 255, -1, NaN]) assert.notEqual(verdict(s, "").kind, "open")
})

test("a wrong password, a locked account and a broken helper differ", () => {
  assert.deepEqual(verdict(1, ""), { kind: "wrong", text: "Wrong password. Try again." })
  assert.deepEqual(verdict(1, "The account is locked due to 3 failed logins.\n(10 minutes left to unlock)\n"), {
    kind: "wrong",
    text: "The account is locked due to 3 failed logins. (10 minutes left to unlock)",
  })
  assert.equal(verdict(2, "").kind, "broken")
})
