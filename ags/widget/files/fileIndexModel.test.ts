import test from "node:test"
import assert from "node:assert/strict"
import { FileIndex } from "./fileIndexModel.ts"

const HOME = "/home/me"
const LIST = [
  "/home/me/Documents/", "/home/me/Documents/Trips/", "/home/me/Documents/Trips/Field notes.pdf",
  "/home/me/Documents/Trips/packing-list.md", "/home/me/Documents/firewood.ods", "/home/me/Projects/Café.PDF", "",
].join("\n")
const ix = FileIndex.from(LIST, HOME)
const names = (q: string, o = {}) => ix.search(q, 10, o).hits.map((h) => h.item.path.split("/").pop())

test("build: folders lose their slash and keep being folders", () => {
  assert.equal(ix.size, 6)
  assert.deepEqual(ix.search("trips", 1).hits[0].item, { path: "/home/me/Documents/Trips", dir: true })
})

test("build: in steps, and only whole at the end", () => {
  const many = Array.from({ length: 4000 }, (_, i) => `/home/me/f${i}`).join("\n")
  const steps = FileIndex.build(many, HOME)
  let n = 0
  let s = steps.next()
  while (!s.done) { n++; s = steps.next() }
  assert.equal(n, 2)
  assert.equal(s.value.size, 4000)
})

test("search: by name, folders only when asked", () => {
  assert.deepEqual(names("fi"), ["firewood.ods", "Field notes.pdf"]) // the shorter name first
  assert.deepEqual(names("trips"), ["Trips"])
  assert.deepEqual(names("trips", { inPaths: true }).sort(), ["Field notes.pdf", "Trips", "packing-list.md"])
  assert.deepEqual(names("cafe"), ["Café.PDF"])
})

test("search: the home folder itself is not part of a path", () => {
  assert.deepEqual(names("home", { inPaths: true }), [])
})

test("search: only one kind, whatever its case", () => {
  assert.deepEqual(names("f", { only: ".pdf" }), ["Field notes.pdf"])
  assert.deepEqual(names("caf", { only: ".pdf" }), ["Café.PDF"])
})

test("search: recent use lifts a file, and the total counts past the limit", () => {
  const recent = new Map([["/home/me/Documents/Trips/Field notes.pdf", 8]])
  assert.deepEqual(names("fi", { recent })[0], "Field notes.pdf")
  const r = ix.search("fi", 1)
  assert.deepEqual([r.hits.length, r.total], [1, 2])
})

test("search: typos, in names and folders, only when nothing is called that", () => {
  assert.deepEqual(names("frewood"), ["firewood.ods"])
  assert.deepEqual(names("feild ntoes"), ["Field notes.pdf"])
  assert.deepEqual(names("tirps ntoes"), [])
  assert.deepEqual(names("tirps ntoes", { inPaths: true }), ["Field notes.pdf"])
  assert.deepEqual(names("feild", { only: ".ods" }), [])
  assert.equal(ix.search("feild", 5).near, 1)
  assert.equal(ix.search("field", 5).near, 0)
})
