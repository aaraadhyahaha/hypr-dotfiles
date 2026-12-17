import { test } from "node:test"
import assert from "node:assert/strict"
import { countText, patchStack, pick, removeStack, STACK_MAX, stackAt } from "./stackModel.ts"
import type { Stack } from "./configModel.ts"

const HOME = "/home/u"
const stacks: Stack[] = [
  { path: "~/Downloads", view: "grid", sort: "modified" },
  { path: "/srv/media/", view: "list", sort: "name" },
]

test("modified: newest first, ties by name", () => {
  const files = [
    { name: "b", modified: 1 },
    { name: "c", modified: 5 },
    { name: "a", modified: 1 },
  ]
  assert.deepEqual(pick(files, "modified").map((f) => f.name), ["c", "a", "b"])
  assert.equal(files[0].name, "b", "the list it was given stays as it was")
})

test("name: numbers count as numbers, case does not matter", () => {
  const files = ["img10", "Img2", "apple"].map((name) => ({ name, modified: 0 }))
  assert.deepEqual(pick(files, "name").map((f) => f.name), ["apple", "Img2", "img10"])
})

test("only the first STACK_MAX, taken after sorting", () => {
  const files = Array.from({ length: 30 }, (_, i) => ({ name: `f${i}`, modified: i }))
  const shown = pick(files, "modified")
  assert.equal(shown.length, STACK_MAX)
  assert.equal(shown[0].name, "f29")
})

test("count line", () => {
  assert.equal(countText(1, 1), "1 item")
  assert.equal(countText(5, 5), "5 items")
  assert.equal(countText(24, 30), "24 of 30 items")
})

test("a stack is found, changed and removed however its path is written", () => {
  assert.equal(stackAt(stacks, "/home/u/Downloads", HOME), stacks[0])
  assert.equal(stackAt(stacks, "/srv/media", HOME), stacks[1])
  assert.equal(stackAt(stacks, "/nope", HOME), null)
  const next = patchStack(stacks, "/home/u/Downloads/", HOME, { view: "list" })
  assert.deepEqual(next[0], { path: "~/Downloads", view: "list", sort: "modified" })
  assert.equal(next[1], stacks[1])
  assert.deepEqual(removeStack(stacks, "/home/u/Downloads", HOME), [stacks[1]])
})
