import { test } from "node:test"
import assert from "node:assert/strict"
import { isRemovable } from "./reorderModel.ts"

test("only a pinned app can be removed by dragging it off", () => {
  const pinned = ["org.gnome.Nautilus", "kitty"]
  assert.equal(isRemovable("kitty", pinned), true)
  assert.equal(isRemovable("firefox", pinned), false) // running, not pinned: it slides back
  assert.equal(isRemovable("kitty", []), false)
})

test("a class: app is never removable, pinned or not", () => {
  assert.equal(isRemovable("class:steam_app_1", ["class:steam_app_1"]), false)
  assert.equal(isRemovable("class:foo", []), false)
})
