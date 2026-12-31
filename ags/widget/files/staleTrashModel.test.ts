import test from "node:test"
import assert from "node:assert/strict"
import { staleRecords } from "./staleTrashModel.ts"

const NOW = 1_000_000
const old = (name: string) => ({ name, modified: NOW - 3600 })

test("a record whose item is gone is stale, one with its item is not", () => {
  const records = [old("Projects.trashinfo"), old("notes.md.trashinfo")]
  assert.deepEqual(staleRecords(records, new Set(["notes.md"]), NOW), ["Projects.trashinfo"])
})

test("a new record is left alone: its file may still be on the way", () => {
  assert.deepEqual(staleRecords([{ name: "a.trashinfo", modified: NOW - 5 }], new Set(), NOW), [])
  assert.deepEqual(staleRecords([{ name: "a.trashinfo", modified: NOW + 500 }], new Set(), NOW), [])
})

test("only the last ending is the record's own", () => {
  assert.deepEqual(staleRecords([old("a.trashinfo.trashinfo")], new Set(["a.trashinfo"]), NOW), [])
  assert.deepEqual(staleRecords([old("a.trashinfo.trashinfo")], new Set(["a"]), NOW), ["a.trashinfo.trashinfo"])
})

test("anything else in the folder is not a record", () => {
  assert.deepEqual(staleRecords([old("README"), old("a.trashinfo.X1Y2")], new Set(), NOW), [])
})
