import { test } from "node:test"
import assert from "node:assert/strict"
import { search } from "./settingsModel.ts"

const pages = [
  { id: "dock", title: "Dock", icon: "apps", groups: [[{ label: "Hide", hint: "Under windows", choices: [{ text: "Never" }] }], [{ label: "Magnification" }]] },
  { id: "sound", title: "Sound", icon: "volume_up", groups: [[{ label: "Volume" }]] },
]
const found = (q: string) => search(pages, q)?.map((h) => [h.page.id, ...h.rows.map((r) => r.label)])

test("no words: no search", () => {
  assert.equal(search(pages, ""), null)
  assert.equal(search(pages, "   "), null)
})

test("a label, hint, choice or page title finds the row, in any case", () => {
  assert.deepEqual(found("magn"), [["dock", "Magnification"]])
  assert.deepEqual(found("under"), [["dock", "Hide"]])
  assert.deepEqual(found("NEVER"), [["dock", "Hide"]])
  assert.deepEqual(found("dock"), [["dock", "Hide", "Magnification"]])
})

test("every word has to match, and pages without a hit are left out", () => {
  assert.deepEqual(found("dock hide"), [["dock", "Hide"]])
  assert.deepEqual(found("dock volume"), [])
})
