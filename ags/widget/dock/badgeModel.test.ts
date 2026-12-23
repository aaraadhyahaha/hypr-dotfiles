import { test } from "node:test"
import assert from "node:assert/strict"
import { badgeFor, badgeMetrics, barRect, barInset, composeBadges, entryKey, fillRect, isOwn, mergeEntry, unseen } from "./badgeModel.ts"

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

test("the second of the last look: only what was there to see is read", () => {
  const n = [{ key: "a", time: 10, id: 1 }, { key: "a", time: 10, id: 2 }, { key: "a", time: 9, id: 3 }]
  assert.deepEqual(unseen(n, { a: 10 }, new Set([1])), { a: 1 })
})

test("history from before the shell started badges nothing", () => {
  const n = [{ key: "a", time: 99, id: 1 }, { key: "a", time: 100, id: 2 }, { key: "a", time: 101, id: 3 }]
  assert.deepEqual(unseen(n, {}, new Set([2]), 100), { a: 1 })
})

test("the shell's own notifications are nobody's", () => {
  assert.equal(isOwn("Pomodoro"), true)
  assert.equal(isOwn("Trash"), true)
  assert.equal(isOwn("kitty"), false)
})

test("badges by app key; entries match case-insensitively, the focused app is not urgent", () => {
  const entries = new Map([["org.gnome.nautilus", mergeEntry(undefined, { progress: 0.5, "progress-visible": true, urgent: true })]])
  const all = composeBadges(["org.gnome.Nautilus", "idle"], entries, { kitty: 2 }, "org.gnome.Nautilus")
  assert.deepEqual(all, {
    "org.gnome.Nautilus": { text: null, progress: 0.5, urgent: false },
    kitty: { text: "2", progress: null, urgent: false },
  })
})

test("the badge scales with the icon and its text stays legible", () => {
  assert.deepEqual(badgeMetrics(48), { px: 11, h: 16, pad: 4, over: 4, ring: 1.5 })
  assert.equal(badgeMetrics(32).px, 10)
  assert.equal(badgeMetrics(96).px, 22)
})

test("the progress capsule sits in the lower third, inset from the sides", () => {
  const icon = { x: 0, y: 0, w: 96, h: 96 } // magnified twice
  const bar = barRect(icon, 48)
  assert.equal(bar.h, 14)
  assert.equal(barInset(icon, 48), 3)
  assert.ok(bar.x > 0 && bar.x + bar.w < 96 && bar.y > 64 && bar.y + bar.h < 96)
})

test("the fill keeps a margin all round, even full, and never looks broken", () => {
  const bar = { x: 10, y: 20, w: 40, h: 9 }
  assert.deepEqual(fillRect(bar, 2, 1), { x: 12, y: 22, w: 36, h: 5 })
  assert.equal(fillRect(bar, 2, 2).w, 36)
  assert.equal(fillRect(bar, 2, 0.5).w, 18)
  assert.equal(fillRect(bar, 2, 0.01).w, 5)
  assert.equal(fillRect(bar, 2, 0).w, 0)
})
