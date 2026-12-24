import { test } from "node:test"
import assert from "node:assert/strict"
import { cleanName, matchApp } from "./appIconModel.ts"

const apps = [
  { id: "todoist.desktop", wmClass: "todoist", name: "Todoist", exec: "env" },
  { id: "zen.desktop", wmClass: "zen", name: "Zen Browser", exec: "/opt/zen-browser-bin/zen-bin" },
  { id: "com.microsoft.VSCode.desktop", wmClass: "com.microsoft.VSCode", name: "Visual Studio Code", exec: "code" },
  { id: "google-chrome.desktop", wmClass: "google-chrome", name: "Google Chrome", exec: "/usr/bin/google-chrome-stable" },
]
const id = (...hints: (string | null | undefined)[]) => matchApp(hints, apps)?.id ?? null

test("matches id, WM class, name and program, ignoring case", () => {
  assert.equal(id("Zen"), "zen.desktop")
  assert.equal(id("com.microsoft.vscode"), "com.microsoft.VSCode.desktop")
  assert.equal(id("Google Chrome"), "google-chrome.desktop")
  assert.equal(id("zen-bin"), "zen.desktop")
  assert.equal(id("code"), "com.microsoft.VSCode.desktop")
})

test("takes the first hint that matches, skipping empty ones", () => {
  assert.equal(id(undefined, "", "nope", "zen.desktop", "code"), "zen.desktop")
})

test("wrapper programs and unknown hints match nothing", () => {
  assert.equal(id("env"), null)
  assert.equal(id("notify-send"), null)
  assert.equal(id(), null)
})

test("cleanName drops versions, packaging words and generic tails", () => {
  assert.equal(cleanName("Vaultite (0.16.0)"), "Vaultite")
  assert.equal(cleanName("Blender 4.2"), "Blender")
  assert.equal(cleanName("Kdenlive AppImage"), "Kdenlive")
  assert.equal(cleanName("OBS Studio (Flatpak)"), "OBS Studio")
  assert.equal(cleanName("Foo v2 - AppImage"), "Foo")
  assert.equal(cleanName("mpv Media Player"), "mpv")
  assert.equal(cleanName("VLC media player"), "VLC")
  assert.equal(cleanName("Yazi File Manager"), "Yazi")
  assert.equal(cleanName("Hardware Locality lstopo", "lstopo.desktop"), "lstopo")
})

test("cleanName keeps a name when unsure, and never returns an empty one", () => {
  const keep = ["Advanced Network Configuration", "Camera", "Disk Usage Analyzer", "Document Viewer", "Files", "Image Viewer", "Video Player", "Volume Control", "Zen Browser", "btop++", "Pi-Harness", "Qt5 Settings", "AppImageLauncher Settings", "Simple Media Player", "File Manager", "Media Player", "AppImage", "Flatpak", "2048"]
  for (const name of keep) assert.equal(cleanName(name), name)
  assert.equal(cleanName("(1.0)"), "(1.0)")
})
