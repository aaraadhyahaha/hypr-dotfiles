import { test } from "node:test"
import assert from "node:assert/strict"
import { fitTitles } from "./stripModel.ts"

const titles = [
  { width: 40, keep: true },
  { width: 50, keep: true },
  { width: 45, keep: false },
  { width: 45, keep: false },
  { width: 60, keep: false },
]

test("everything shows when it fits exactly", () => {
  assert.deepEqual(fitTitles(titles, 240), [true, true, true, true, true])
})

test("menu titles drop from the end", () => {
  assert.deepEqual(fitTitles(titles, 239), [true, true, true, true, false])
  assert.deepEqual(fitTitles(titles, 179), [true, true, true, false, false])
})

test("the logo and the app name never drop", () => {
  assert.deepEqual(fitTitles(titles, 10), [true, true, false, false, false])
})
