import { test } from "node:test"
import assert from "node:assert/strict"
import { besideRows, readingOf } from "./ccMenuModel.ts"
import type { Row, Toggle } from "../menu/types.ts"

const toggle = (on: boolean) => ({ on: { peek: () => on }, set: () => {} }) as unknown as Toggle
const item = (text: string, more = {}): Row => ({ kind: "item", text, ...more })
const sep: Row = { kind: "sep" }
const wifi = (on = true): Row[] => [
  { kind: "head", text: "Wi-Fi", toggle: toggle(on) }, sep, { kind: "label", text: "Known Networks" },
  item("Home", { on: true }), item("Phone", { on: false }), sep, item("Other Networks", { sub: () => [] }), sep, item("Wi-Fi Settings…"),
]
const names = (rows: Row[]) => rows.map((r) => (r.kind === "sep" ? "-" : "text" in r ? r.text : r.kind))

test("a reading is what is in use, Off, or none", () => {
  assert.equal(readingOf(wifi(), "Not Connected"), "Home")
  assert.equal(readingOf(wifi(false), "Not Connected"), "Off")
  assert.equal(readingOf([item("Phone", { on: false })], "Not Connected"), "Not Connected")
})

test("beside the menu a nested submenu is a row that opens more", () => {
  let opened = 0
  const rows = besideRows(wifi(), () => opened++)
  assert.deepEqual(names(rows), ["Wi-Fi", "-", "Known Networks", "Home", "Phone", "-", "Other Networks…", "Wi-Fi Settings…"])
  const other = rows.at(-2)!
  assert.ok(other.kind === "item" && !other.sub)
  if (other.kind === "item") other.act?.()
  assert.equal(opened, 1)
})

test("bare: from the first hairline on", () => {
  const rows: Row[] = [{ kind: "head", text: "Sound" }, sep, { kind: "label", text: "Output" }, item("Speakers"), sep, item("Sound Settings…")]
  assert.deepEqual(names(besideRows(rows, () => {}, true)), ["Output", "Speakers", "-", "Sound Settings…"])
})
