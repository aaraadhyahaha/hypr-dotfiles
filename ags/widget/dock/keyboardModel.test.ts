import { test } from "node:test"
import assert from "node:assert/strict"
import { jump, keyCommand, move, nthApp, reselect, typed } from "./keyboardModel.ts"

test("arrows run along the dock, the one away from the edge opens the menu", () => {
  assert.equal(keyCommand("bottom", "Left"), "prev")
  assert.equal(keyCommand("bottom", "KP_Right"), "next")
  assert.equal(keyCommand("bottom", "Up"), "menu")
  assert.equal(keyCommand("bottom", "Down"), null)
  assert.equal(keyCommand("left", "Up"), "prev")
  assert.equal(keyCommand("left", "Right"), "menu")
  assert.equal(keyCommand("right", "Down"), "next")
  assert.equal(keyCommand("right", "Left"), "menu")
  assert.equal(keyCommand("right", "Menu"), "menu")
  assert.equal(keyCommand("bottom", "Home"), "first")
  assert.equal(keyCommand("bottom", "End"), "last")
  assert.equal(keyCommand("bottom", "KP_Enter"), "open")
  assert.equal(keyCommand("bottom", "Escape"), "leave")
  assert.equal(keyCommand("bottom", "k"), null)
})

test("moving stops at the ends", () => {
  assert.equal(move(4, 0, "prev"), 0)
  assert.equal(move(4, 0, "next"), 1)
  assert.equal(move(4, 3, "next"), 3)
  assert.equal(move(4, 2, "first"), 0)
  assert.equal(move(4, 0, "last"), 3)
})

test("reselect keeps the item, else its place, else nothing", () => {
  assert.equal(reselect(["a", "b", "c"], ["c", "b"], "b"), "b")
  assert.equal(reselect(["a", "b", "c"], ["a", "c"], "b"), "c")
  assert.equal(reselect(["a", "b", "c"], ["a", "b"], "c"), "b")
  assert.equal(reselect(["a"], [], "a"), null)
  assert.equal(reselect([], ["a"], null), "a")
})

test("typed keys add up until a pause", () => {
  const a = typed({ text: "", at: -Infinity }, "F", 0, 800)
  assert.equal(a.text, "f")
  assert.equal(typed(a, "i", 500, 800).text, "fi")
  assert.equal(typed(a, "k", 900, 800).text, "k")
})

test("jump goes to a name by its start, then by a later word", () => {
  const names = ["Files", "kitty", "Calculator", "Document Viewer", "Fonts", "Trash"]
  assert.equal(jump(names, 0, "k"), 1)
  assert.equal(jump(names, 0, "f"), 4) // one letter goes on from here
  assert.equal(jump(names, 4, "f"), 0)
  assert.equal(jump(names, 4, "ff"), 0)
  assert.equal(jump(names, 0, "fo"), 4)
  assert.equal(jump(names, 0, "vie"), 3)
  assert.equal(jump(names, 2, "zz"), 2)
  assert.equal(jump(names, 2, ""), 2)
})

test("activate counts apps only, from 1", () => {
  const items = [{ kind: "app", key: "a" }, { kind: "separator", key: "s" }, { kind: "app", key: "b" }, { kind: "trash", key: "trash" }]
  assert.equal(nthApp(items, "1"), "a")
  assert.equal(nthApp(items, "2"), "b")
  assert.equal(nthApp(items, "3"), null)
  assert.equal(nthApp(items, "0"), null)
  assert.equal(nthApp(items, "x"), null)
})
