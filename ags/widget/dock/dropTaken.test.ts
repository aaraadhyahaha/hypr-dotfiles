import { test } from "node:test"
import assert from "node:assert/strict"
import { APP_MIME, appDrop, dropTaken, takeAppDrop } from "./dropModel.ts"

test("a drag is taken only if the dock counted a drop after it began", () => {
  const begin = appDrop.n
  assert.equal(dropTaken(begin), false) // released over nothing
  takeAppDrop()
  assert.equal(dropTaken(begin), true)
  assert.equal(dropTaken(appDrop.n), false) // the next drag starts from the new count
})

test("a drop taken a long time ago doesn't count for a later drag", () => {
  takeAppDrop()
  const later = appDrop.n // no 1.5s window to expire: the count says it
  assert.equal(dropTaken(later), false)
})

test("the app drag has its own mime type, not text", () => {
  assert.equal(APP_MIME, "application/x-ags-app")
  assert.ok(!APP_MIME.startsWith("text/"))
})
