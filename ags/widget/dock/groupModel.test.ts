import { test } from "node:test"
import assert from "node:assert/strict"
import { groupWindows, identify, MIN_WORKSPACE, type RawClient } from "./groupModel.ts"

const apps = [
  { id: "kitty.desktop", name: "kitty", exec: "kitty" },
  { id: "org.gnome.Nautilus.desktop", name: "Files", exec: "nautilus" },
  { id: "appimagekit_abc_continuum.desktop", name: "Continuum", wmClass: "continuum", exec: "Continuum.AppImage" },
  { id: "zen.desktop", name: "Zen Browser", wmClass: "zen", exec: "zen-browser" },
]
const client = (address: string, cls: string, extra: Partial<RawClient> = {}): RawClient => ({
  address, class: cls, initialClass: cls, title: cls, workspaceName: "1", workspaceId: 1, focusHistory: 0, mapped: true, ...extra,
})

test("classes resolve to desktop ids without the .desktop suffix", () => {
  assert.equal(identify({ class: "org.gnome.Nautilus", initialClass: "org.gnome.Nautilus" }, apps).key, "org.gnome.Nautilus")
  assert.equal(identify({ class: "continuum", initialClass: "continuum" }, apps).key, "appimagekit_abc_continuum")
})

test("an unknown class groups under itself and has no desktop id", () => {
  const r = identify({ class: "MyTool", initialClass: "MyTool" }, apps)
  assert.deepEqual(r, { key: "class:mytool", desktopId: null, name: "MyTool" })
})

test("windows group by app, most recently focused first, flags set", () => {
  const groups = groupWindows(
    [
      client("0x1", "kitty", { focusHistory: 3 }),
      client("0x2", "zen"),
      client("0x3", "kitty", { focusHistory: 1, workspaceName: MIN_WORKSPACE, workspaceId: -97 }),
    ],
    apps,
    new Set(["0x2"]),
  )
  assert.deepEqual(groups.map((g) => g.key), ["kitty", "zen"])
  assert.deepEqual(groups[0].windows.map((w) => w.address), ["0x3", "0x1"])
  assert.equal(groups[0].windows[0].minimized, true)
  assert.equal(groups[1].windows[0].urgent, true)
})

test("unmapped and classless windows are ignored", () => {
  assert.deepEqual(groupWindows([client("0x1", "kitty", { mapped: false }), client("0x2", "")], apps), [])
})
