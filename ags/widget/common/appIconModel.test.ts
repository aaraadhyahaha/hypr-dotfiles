import { test } from "node:test"
import assert from "node:assert/strict"
import { matchApp } from "./appIconModel.ts"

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
