import { test } from "node:test"
import assert from "node:assert/strict"
import { badgeFor, entryKey, mergeEntry, unseen } from "./badgeModel.ts"

test("launcher URIs become app keys", () => {
  assert.equal(entryKey("application://org.telegram.desktop.desktop"), "org.telegram.desktop")
  assert.equal(entryKey("zen.desktop"), "zen")
})

test("updates merge and progress is clamped", () => {
  const a = mergeEntry(undefined, { count: 3, "count-visible": true })
  const b = mergeEntry(a, { progress: 7, "progress-visible": true })
  assert.deepEqual(b, { count: 3, countVisible: true, progress: 1, progressVisible: true, urgent: false })
})

test("unseen counts only what arrived after the last look", () => {
  const n = [{ key: "a", time: 5 }, { key: "a", time: 20 }, { key: "b", time: 1 }]
  assert.deepEqual(unseen(n, { a: 10 }), { a: 1, b: 1 })
})

test("an app's own count beats notifications; big counts cap", () => {
  assert.equal(badgeFor(mergeEntry(undefined, { count: 4, "count-visible": true }), 2).text, "4")
  assert.equal(badgeFor(undefined, 2).text, "2")
  assert.equal(badgeFor(undefined, 120).text, "99+")
  assert.equal(badgeFor(undefined, 0).text, null)
  assert.equal(badgeFor(mergeEntry(undefined, { progress: 0.5, "progress-visible": true }), 0).progress, 0.5)
})
