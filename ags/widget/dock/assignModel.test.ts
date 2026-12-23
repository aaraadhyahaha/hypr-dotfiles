import { test } from "node:test"
import assert from "node:assert/strict"
import { assignedTo, assignTsv, classKeys, loginTargets, withAssign } from "./assignModel.ts"

test("classes: the windows', plus the expected one", () => {
  assert.deepEqual(classKeys("org.gnome.Calculator", [], null), ["org.gnome.calculator"])
  assert.deepEqual(classKeys("code", ["Code", "Code"], "Code"), ["code"])
  assert.deepEqual(classKeys("zen-browser", ["zen"], "zen-alpha"), ["zen", "zen-alpha"])
  assert.deepEqual(classKeys("class:Some App", ["Some App"], null), ["some app"])
  assert.deepEqual(classKeys("kitty", ["bad\tclass", "also\nbad", ""], null), ["kitty"])
})

test("assigning sets and clears every class of the app", () => {
  const a = withAssign({ other: 2 }, ["zen", "zen-alpha"], 4)
  assert.deepEqual(a, { other: 2, zen: 4, "zen-alpha": 4 })
  assert.equal(assignedTo(a, ["nope", "zen-alpha"]), 4)
  assert.deepEqual(withAssign(a, ["zen", "zen-alpha"], null), { other: 2 })
  assert.equal(assignedTo({ zen: 10 }, ["zen"]), null)
})

test("the TSV is one clean line per class, without the Desk", () => {
  assert.equal(assignTsv({ kitty: 4, "some app": 1, desk: 10, "a\tb": 2, "c\nd": 3 }), "kitty\t4\nsome app\t1\n")
  assert.equal(assignTsv({}), "")
})

test("login items skip running and uninstalled apps", () => {
  assert.deepEqual(loginTargets(["a", "b", "c"], new Set(["b"]), (k) => k !== "c"), ["a"])
})
