import test from "node:test"
import assert from "node:assert/strict"
import { addStacks, appFromPath, appFromText, fromEntries, fromText, planDrop } from "./dropModel.ts"
import type { Over, Payload } from "./dropModel.ts"

const none: Over = { kind: null, canOpen: false, right: false }
const files: Payload = { apps: [], files: 2, folders: 0 }
const folder: Payload = { apps: [], files: 0, folders: 1 }

test("ags-app text names the app, with or without .desktop", () => {
  assert.equal(appFromText("ags-app:kitty"), "kitty")
  assert.equal(appFromText("ags-app:org.gnome.Nautilus.desktop"), "org.gnome.Nautilus")
  assert.equal(appFromText("ags-app:"), null)
  assert.equal(appFromText("ags-app:a/b"), null)
  assert.equal(appFromText("hello"), null)
  assert.equal(fromText("hello"), null)
  assert.deepEqual(fromText("ags-app:kitty"), { apps: ["kitty"], files: 0, folders: 0 })
})

test(".desktop files name an app by their file name", () => {
  assert.equal(appFromPath("/usr/share/applications/kitty.desktop"), "kitty")
  assert.equal(appFromPath("/home/me/notes.txt"), null)
  assert.equal(appFromPath("/home/me/.desktop"), null)
})

test("a drop of only .desktop files is apps; anything else is files and folders", () => {
  assert.deepEqual(fromEntries([{ path: "/a/kitty.desktop", dir: false }]), { apps: ["kitty"], files: 0, folders: 0 })
  assert.deepEqual(fromEntries([{ path: "/a/kitty.desktop", dir: false }, { path: "/a/b.txt", dir: false }]), { apps: [], files: 2, folders: 0 })
  assert.deepEqual(fromEntries([{ path: "/a/x.desktop", dir: true }]), { apps: [], files: 0, folders: 1 })
  assert.deepEqual(fromEntries([]), { apps: [], files: 0, folders: 0 })
})

test("apps pin wherever they land", () => {
  const apps: Payload = { apps: ["kitty"], files: 0, folders: 0 }
  assert.equal(planDrop(apps, none), "pin")
  assert.equal(planDrop(apps, { kind: "trash", canOpen: false, right: true }), "pin")
})

test("files open in an app that takes them; others are not a target", () => {
  assert.equal(planDrop(files, { kind: "app", canOpen: true, right: false }), "open")
  assert.equal(planDrop(files, { kind: "app", canOpen: false, right: false }), "none")
  assert.equal(planDrop(files, none), "none")
  assert.equal(planDrop(files, { kind: "stack", canOpen: false, right: true }), "none")
})

test("a folder right of the separator becomes a stack; on an app it opens", () => {
  assert.equal(planDrop(folder, { kind: "stack", canOpen: false, right: true }), "stack")
  assert.equal(planDrop(folder, { kind: null, canOpen: false, right: true }), "stack")
  assert.equal(planDrop(folder, { kind: null, canOpen: false, right: false }), "none")
  assert.equal(planDrop(folder, { kind: "app", canOpen: true, right: false }), "open")
  assert.equal(planDrop({ apps: [], files: 1, folders: 1 }, { kind: null, canOpen: false, right: true }), "none")
})

test("the trash is highlighted for files and folders, never a stack", () => {
  assert.equal(planDrop(files, { kind: "trash", canOpen: false, right: true }), "trash")
  assert.equal(planDrop(folder, { kind: "trash", canOpen: false, right: true }), "trash")
})

test("nothing, or unreadable text, is no plan", () => {
  assert.equal(planDrop(null, none), "none")
  assert.equal(planDrop({ apps: [], files: 0, folders: 0 }, none), "none")
})

test("addStacks dedupes through ~ and trailing slashes, and keeps the array when nothing is new", () => {
  const have = [{ path: "~/Downloads", view: "grid" as const, sort: "modified" as const }]
  assert.equal(addStacks(have, ["/home/me/Downloads"], "/home/me"), have)
  assert.equal(addStacks(have, ["/home/me/Downloads/"], "/home/me"), have)
  const next = addStacks(have, ["/home/me/Music", "/home/me/Music"], "/home/me")
  assert.deepEqual(next.map((s) => s.path), ["~/Downloads", "/home/me/Music"])
  assert.deepEqual(next[1], { path: "/home/me/Music", view: "grid", sort: "modified" })
})
