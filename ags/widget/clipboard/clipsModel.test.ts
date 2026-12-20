import test from "node:test"
import assert from "node:assert/strict"
import { CUT, findClips, parseClips } from "./clipsModel.ts"

const LIST = [
  "9\tThe ferry  leaves at 07:40",
  "8\t[[ binary data 120 KiB png 1670x183 ]]",
  "7\thttps://example.org/tides",
  "6\t[[ binary data 3 KiB ]]",
  "5\tx",
  `4\t${"a".repeat(CUT)}`,
  "no tab here",
  "",
].join("\n")
const clips = parseClips(LIST)

test("parseClips: kind and size", () => {
  assert.deepEqual(clips.map((c) => [c.id, c.kind, c.about]), [
    ["9", "text", "Text · 25 characters"],
    ["8", "image", "Image · PNG · 1670 × 183 · 120 KiB"],
    ["7", "link", "Link"],
    ["6", "binary", "Data · 3 KiB"],
    ["5", "text", "Text · 1 character"],
    ["4", "text", "Text · over 2,000 characters"],
  ])
  assert.equal(clips[0].name, "The ferry leaves at 07:40")
  assert.equal(clips[0].line, "9\tThe ferry  leaves at 07:40") // as listed: `cliphist delete` needs it
  assert.equal(clips[5].name.length, 161)
})

test("findClips: every word, newest first, all counted", () => {
  const ids = (q: string, max = 9) => findClips(clips, q, max).hits.map((c) => c.id)
  assert.deepEqual(ids("ferry 07"), ["9"])
  assert.deepEqual(ids("image png"), ["8"])
  assert.deepEqual(ids("characters"), []) // the size isn't part of the text
  assert.deepEqual(findClips(clips, "", 2).total, 6)
  assert.deepEqual(ids("", 2), ["9", "8"])
})
