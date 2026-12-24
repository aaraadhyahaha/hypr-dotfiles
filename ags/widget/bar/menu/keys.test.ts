import { test } from "node:test"
import assert from "node:assert/strict"
import { keyText, parseKey } from "./keys.ts"

test("keyText: symbols in the order given, the key last", () => {
  assert.equal(keyText("C S T"), "⌃ ⇧ T")
  assert.equal(keyText("W A Space"), "⌘ ⌥ Space")
  assert.equal(keyText("F11"), "F11")
  assert.equal(keyText("A ←"), "⌥ ←")
  assert.equal(keyText(undefined), "")
  assert.equal(keyText(""), "")
})

test("a key may be a letter that is also a modifier's", () => {
  assert.deepEqual(parseKey("C C"), { mods: ["C"], key: "C" })
  assert.equal(keyText("C S A"), "⌃ ⇧ A")
  assert.equal(keyText("W"), "W")
})

test("not a shortcut", () => {
  assert.equal(parseKey(""), null)
  assert.equal(parseKey("Ctrl T"), null)
  assert.equal(keyText("Ctrl T"), "Ctrl T")
})
