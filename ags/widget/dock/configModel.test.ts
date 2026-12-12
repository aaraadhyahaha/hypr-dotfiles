import { test } from "node:test"
import assert from "node:assert/strict"
import { DEFAULTS, normalize, parseConfig, serializeConfig } from "./configModel.ts"

test("a missing file gives the defaults and is fine", () => {
  const r = parseConfig(null)
  assert.equal(r.ok, true)
  assert.deepEqual(r.config, DEFAULTS)
})

test("unusable text gives the defaults and says so", () => {
  for (const bad of ["{", "[]", "3", "null"]) assert.equal(parseConfig(bad).ok, false, bad)
})

test("values are clamped, snapped to even, and unknown enums fall back", () => {
  const c = normalize({ iconSize: 500, magnification: 9, position: "top", mode: 4 })
  assert.equal(c.iconSize, 96)
  assert.equal(c.magnification, 2)
  assert.equal(c.position, "bottom")
  assert.equal(c.mode, "dodge")
  assert.equal(normalize({ iconSize: 47 }).iconSize, 48)
})

test("pinned is deduplicated; an empty stack list stays empty", () => {
  assert.deepEqual(normalize({ pinned: ["a", "a", 3, ""] }).pinned, ["a"])
  assert.deepEqual(normalize({ stacks: [] }).stacks, [])
})

test("assignments keep only real workspaces, classes lowercased", () => {
  assert.deepEqual(normalize({ assign: { Kitty: 2, zen: 0, code: "3", a: 11 } }).assign, { kitty: 2 })
})

test("round trip", () => {
  const c = normalize({ position: "left", pinned: ["kitty"] })
  assert.deepEqual(parseConfig(serializeConfig(c)).config, c)
})

test("defaults are never shared by reference", () => {
  normalize({}).stacks[0].path = "changed"
  assert.equal(DEFAULTS.stacks[0].path, "~/Downloads")
})
