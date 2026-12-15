import { test } from "node:test"
import assert from "node:assert/strict"
import { bareAction, plainLabel, tidy } from "./trayMenuModel.ts"

test("plainLabel drops the access key mark and keeps real underscores", () => {
  assert.equal(plainLabel("_Quit"), "Quit")
  assert.equal(plainLabel("Save _As…"), "Save As…")
  assert.equal(plainLabel("my__file"), "my_file")
})

test("bareAction strips the group's prefix", () => {
  assert.equal(bareAction("dbusmenu.12"), "12")
  assert.equal(bareAction("12"), "12")
})

test("tidy keeps separators only between rows", () => {
  const rows = (s: string) => [...s].map((c) => ({ kind: c === "-" ? "sep" : "item" }))
  const show = (s: string) => tidy(rows(s)).map((r) => (r.kind === "sep" ? "-" : "x")).join("")
  assert.equal(show("--x--x-"), "x-x")
  assert.equal(show("--"), "")
  assert.equal(show("xx"), "xx")
})
