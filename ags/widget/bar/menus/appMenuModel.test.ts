import { test } from "node:test"
import assert from "node:assert/strict"
import { clip, curated, focusAfter, menusFor, sendable } from "./appMenuModel.ts"

test("curated apps are found by class, whatever its case", () => {
  const ids = { zen: "zen", firefox: "firefox", "google-chrome": "chrome", kitty: "kitty", "yazi-files": "yazi", code: "code", Code: "code", "dev.zed.Zed": "zed", obsidian: "obsidian" }
  for (const [cls, id] of Object.entries(ids)) assert.equal(menusFor(cls, "x").id, id, cls)
})

test("Yazi in a terminal has Yazi's menus, other titles don't", () => {
  assert.equal(menusFor("kitty", "Yazi: ~/Pictures").name, "Yazi")
  assert.equal(menusFor("kitty", "~/Yazi: x").name, "kitty")
  assert.equal(menusFor("firefox", "Yazi: a guide").name, "Firefox")
})

test("other apps get their name and no menus of their own", () => {
  const a = menusFor("org.gnome.Calculator", "Calculator", "Calculator")
  assert.deepEqual([a.name, a.menus, a.own.map((e) => e?.text)], ["Calculator", [], ["About Calculator"]])
  assert.equal(menusFor("org.example.Thing", "", null).name, "Thing")
  assert.equal(menusFor("", "", null).name, "App")
  assert.notEqual(menusFor("a", "").id, menusFor("b", "").id)
})

test("menu order is the prototype's", () => {
  assert.deepEqual(menusFor("zen", "").menus.map((m) => m[0]), ["File", "Edit", "View", "History", "Bookmarks"])
  assert.deepEqual(menusFor("kitty", "").menus.map((m) => m[0]), ["Shell", "Edit", "View"])
  assert.deepEqual(menusFor("yazi-files", "").menus.map((m) => m[0]), ["File", "Edit", "View"])
})

const all = curated.flatMap((a) => [...a.own, ...a.menus.flatMap((m) => m[1])].flatMap((e) => (e ? [{ app: a.id, ...e }] : [])))

test("every shortcut in the tables can be sent", () => {
  for (const e of all) if (e.key) assert.ok(sendable(e.key), `${e.app}: ${e.text} (${e.key})`)
  for (const a of curated) if (a.quit) assert.ok(sendable(a.quit), a.id)
})

test("no app has one shortcut on two rows, or one text twice in a menu", () => {
  for (const a of curated) {
    const keys = all.filter((e) => e.app === a.id && e.key).map((e) => e.key)
    assert.equal(new Set(keys).size, keys.length, a.id)
    for (const [name, list] of a.menus) {
      const texts = list.flatMap((e) => (e ? [e.text] : []))
      assert.equal(new Set(texts).size, texts.length, `${a.id} ${name}`)
    }
  }
})

test("only these rows can do nothing", () => {
  const dead = all.filter((e) => !e.key && !e.run && !e.text.startsWith("About ")).map((e) => `${e.app}: ${e.text}`)
  assert.deepEqual(dead, ["zen: Open File…", "zen: Bookmark All Tabs…"])
})

test("shortcuts become what send_shortcut takes", () => {
  const cases: [string, string, string][] = [
    ["C S T", "CTRL SHIFT", "t"], ["C A S S", "CTRL ALT SHIFT", "s"], ["A ←", "ALT", "Left"], ["C S Del", "CTRL SHIFT", "Delete"],
    ["C S ⌫", "CTRL SHIFT", "BackSpace"], ["C +", "CTRL", "equal"], ["C −", "CTRL", "minus"], ["C 0", "CTRL", "0"], ["F11", "", "F11"],
    ["C S F2", "CTRL SHIFT", "F2"], ["a", "", "a"], ["Enter", "", "Return"], ["~", "SHIFT", "grave"], ["/", "", "slash"], [".", "", "period"], ["C ,", "CTRL", "comma"],
  ]
  for (const [s, mods, key] of cases) assert.deepEqual(sendable(s), { mods, key }, s)
  for (const bad of ["", "Q T", "C Foo", "F13", 'C "']) assert.equal(sendable(bad), null, bad)
})

test("a long name keeps both ends", () => {
  assert.equal(clip("notes.md"), "notes.md")
  const c = clip("a".repeat(60) + "-final.pdf")
  assert.equal([...c].length, 48)
  assert.ok(c.endsWith("-final.pdf") && c.includes("…"))
})

test("the last window counts while it is in view", () => {
  const a = { address: "0x1", cls: "kitty", title: "" }, b = { ...a, address: "0x2" }
  assert.equal(focusAfter(b, a, true), b)
  assert.equal(focusAfter(null, a, true), a)
  assert.equal(focusAfter(null, a, false), null)
  assert.equal(focusAfter(null, null, false), null)
})
