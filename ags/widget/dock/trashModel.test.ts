import { test } from "node:test"
import assert from "node:assert/strict"
import { emptyQuestion, failureText, itemsText } from "./trashModel.ts"

test("failures name the first three files", () => {
  assert.equal(failureText(["a"]), "a")
  assert.equal(failureText(["a", "b", "c"]), "a\nb\nc")
  assert.equal(failureText(["a", "b", "c", "d", "e"]), "a\nb\nc\nand 2 more")
})

test("counts read as words", () => {
  assert.deepEqual([0, 1, 2].map(itemsText), ["Empty", "1 item", "2 items"])
  assert.equal(emptyQuestion(1), "Delete 1 item permanently?")
  assert.equal(emptyQuestion(12), "Delete 12 items permanently?")
})
