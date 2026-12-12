import { test } from "node:test"
import assert from "node:assert/strict"
import { composeItems, pushRecent, stableOrder, withLeaving, type Compose } from "./itemsModel.ts"
import type { AppGroup, Win } from "./types.ts"

const win = (address: string, appKey: string): Win => ({
  address, appKey, title: address, workspace: "1", workspaceId: 1, focusHistory: 0, urgent: false, minimized: false,
})
const group = (key: string): AppGroup => ({ key, name: key, desktopId: key, windows: [win(`0x${key}`, key)] })
const base: Compose = {
  pinned: ["files", "gone"],
  installed: new Map([["files", { name: "Files" }], ["kitty", { name: "kitty" }], ["zen", { name: "Zen" }]]),
  groups: [group("zen"), group("kitty")],
  order: ["kitty"],
  recent: [],
  showRecent: true,
  minimized: [],
  minimizeInto: "dock",
  stacks: [],
  trash: { enabled: false, full: false },
}
const keys = (c: Compose) => composeItems(c).map((i) => i.key)

test("pinned first (installed only), then running in stable order", () => {
  assert.deepEqual(keys(base), ["files", "kitty", "zen"])
})

test("sections are separated and empty ones leave no separator", () => {
  const c = { ...base, groups: [], recent: ["zen"], stacks: ["~/Downloads"], trash: { enabled: true, full: true } }
  assert.deepEqual(keys(c), ["files", "sep:recent", "zen", "sep:right", "stack:~/Downloads", "trash"])
  assert.deepEqual(keys({ ...c, recent: [] }), ["files", "sep:right", "stack:~/Downloads", "trash"])
})

test("a running or pinned app is never also listed as recent", () => {
  assert.deepEqual(keys({ ...base, recent: ["zen", "files"] }), ["files", "kitty", "zen"])
})

test("minimized windows show on the right only when minimizing into the dock", () => {
  const c = { ...base, minimized: [win("0x9", "kitty")] }
  assert.ok(keys(c).includes("min:0x9"))
  assert.ok(!keys({ ...c, minimizeInto: "app" as const }).includes("min:0x9"))
})

test("stableOrder keeps, appends, drops", () => {
  assert.deepEqual(stableOrder(["a", "b", "c"], ["c", "d", "a"]), ["a", "c", "d"])
})

test("pushRecent moves to front, caps, skips pinned and unknown", () => {
  assert.deepEqual(pushRecent(["a", "b", "c"], "b", [], 3), ["b", "a", "c"])
  assert.deepEqual(pushRecent(["a", "b", "c"], "d", [], 3), ["d", "a", "b"])
  assert.deepEqual(pushRecent(["a"], "p", ["p"]), ["a"])
  assert.deepEqual(pushRecent(["a"], "class:x", []), ["a"])
})

test("leaving keys stay after the neighbour they had", () => {
  assert.deepEqual(withLeaving(["a", "b", "c"], ["a", "c"]), ["a", "b", "c"])
  assert.deepEqual(withLeaving(["x", "a"], ["a", "y"]), ["x", "a", "y"])
  assert.deepEqual(withLeaving([], ["a"]), ["a"])
  assert.deepEqual(withLeaving(["a", "b"], []), ["a", "b"])
})
