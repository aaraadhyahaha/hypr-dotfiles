import { test } from "node:test"
import assert from "node:assert/strict"
import type { Item, Row } from "../menu/types.ts"
import { trayRows, type TrayNode } from "./trayRowsModel.ts"

const sep: TrayNode = { kind: "sep" }
const item = (label: string, action = label, more = {}): TrayNode => ({ kind: "item", label, action, enabled: true, checked: null, ...more })
const sub = (label: string, ...nodes: TrayNode[]): TrayNode => ({ kind: "sub", label, action: label, nodes: () => nodes })
const none = { pick: () => {}, shown: () => {} }
const show = (rows: Row[]) => rows.map((r) => (r.kind === "sep" ? "-" : r.kind === "label" ? `[${r.text}]` : (r as Item).text)).join(" ")

test("separators only between rows", () => {
  assert.equal(show(trayRows([sep, item("a"), sep, sep, item("b"), sep], none)), "a - b")
})

test("checks, dimmed rows and picks come across", () => {
  const log: string[] = []
  const rows = trayRows([item("a", "1", { checked: true }), item("b", "2", { checked: false }), item("c", "3", { enabled: false })], { ...none, pick: (a) => log.push(a) }) as Item[]
  assert.deepEqual(rows.map((r) => [r.id, r.on, r.off]), [["1", true, false], ["2", false, false], ["3", undefined, true]])
  rows[1].act!()
  assert.deepEqual(log, ["2"])
})

test("a submenu is read when asked, and says when it opens and closes", () => {
  const log: unknown[] = []
  const [r] = trayRows([sub("more", item("x"), sep)], { ...none, shown: (...a) => log.push(a) }) as Item[]
  assert.equal(show(r.sub!()), "x")
  r.onSub!(true)
  r.onSub!(false)
  assert.deepEqual(log, [["more", true], ["more", false]])
})

test("a submenu inside a submenu becomes a group under its name", () => {
  const [r] = trayRows([sub("more", item("x"), sub("deep", sep, item("y"), item("z"), sep), item("w"))], none) as Item[]
  assert.equal(show(r.sub!()), "x - [deep] y z - w")
})
