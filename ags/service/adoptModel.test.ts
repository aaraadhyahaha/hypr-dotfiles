import { test } from "node:test"
import assert from "node:assert/strict"
import { floatData, floatsByDefault, namedClasses, windowClass } from "./adoptModel.ts"

const app = (categories: string, more = {}) => ({ id: "tool.desktop", categories, ...more })

test("only small settings utilities float", () => {
  assert.equal(floatsByDefault(app("GTK;Settings;")), true)
  assert.equal(floatsByDefault(app("X-XFCE-SettingsDialog;HardwareSettings")), true)
  assert.equal(floatsByDefault(app("Network;WebBrowser;")), false)
  assert.equal(floatsByDefault(app("DesktopSettings;X-GNOME-NetworkSettings;")), false)
  for (const big of ["TerminalEmulator", "Development", "Office", "Game"]) assert.equal(floatsByDefault(app(`Settings;${big};`)), false)
  assert.equal(floatsByDefault(app("Settings;", { terminal: true })), false)
  assert.equal(floatsByDefault({ id: "x" }), false)
})

test("the class is StartupWMClass, else the desktop id", () => {
  assert.equal(windowClass(app("", { wmClass: "Tool" })), "Tool")
  assert.equal(windowClass({ id: "org.x.Tool.desktop", wmClass: null }), "org.x.Tool")
})

test("classes a rules file names are read, whole patterns are not", () => {
  const lua = String.raw`match = { class = ".*" }, class = "^$", class = "^(a.b|c)$", class = "plain", class = "^(com\\.x\\.Y)$"`
  const named = namedClasses(lua)
  for (const c of ["a.b", "c", "plain", "com.x.Y"]) assert.ok(named.has(c), c)
  assert.ok(!named.has("tool"))
})

test("the data is sorted, one class a line, without named or repeated classes", () => {
  const entries = [app("Settings;", { wmClass: "z" }), app("Settings;", { wmClass: "a" }), app("Settings;", { wmClass: "a" }), app("Settings;", { wmClass: "n" })]
  assert.equal(floatData(entries, new Set(["n"])), "a\nz\n")
  assert.equal(floatData([], new Set()), "")
})
