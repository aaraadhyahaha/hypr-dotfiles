import { test } from "node:test"
import assert from "node:assert/strict"
import { fromEntries, fromText, installedOnly, planDrop } from "./dropModel.ts"
import type { Over } from "./dropModel.ts"

const none: Over = { kind: null, canOpen: false, right: false }
const have = (...keys: string[]) => (k: string) => keys.includes(k)

test("an uninstalled .desktop file plans nothing", () => {
  const p = installedOnly(fromEntries([{ path: "/tmp/Foo.desktop", dir: false }]), have("kitty"))
  assert.deepEqual(p, { apps: [], files: 0, folders: 0 })
  assert.equal(planDrop(p, none), "none")
})

test("an installed one still pins", () => {
  const p = installedOnly(fromEntries([{ path: "/usr/share/applications/kitty.desktop", dir: false }]), have("kitty"))
  assert.equal(planDrop(p, none), "pin")
})

test("a launcher app that isn't installed plans nothing; a mix keeps what is installed", () => {
  assert.equal(planDrop(installedOnly(fromText("ags-app:ghost"), have("kitty")), none), "none")
  const mix = installedOnly(
    fromEntries([{ path: "/x/a.desktop", dir: false }, { path: "/x/b.desktop", dir: false }]),
    have("b"),
  )
  assert.deepEqual(mix?.apps, ["b"])
  assert.equal(planDrop(mix, none), "pin")
})

test("files, folders and an empty payload pass through untouched", () => {
  const files = fromEntries([{ path: "/x/a.txt", dir: false }])
  assert.equal(installedOnly(files, have()), files)
  assert.equal(installedOnly(null, have()), null)
})
