import test from "node:test"
import assert from "node:assert/strict"
import {
  SURE, Top, boost, completion, firstSel, fold, keepSel, learn, remember, linesOf, moveLine, score, scoreAny, scoreFile, sections,
  type Picks, type Pool,
} from "./searchModel.ts"

const NOW = 1_800_000_000_000
const DAY = 86_400_000

test("fold drops case and accents", () => {
  assert.equal(fold("Café Ünïcode"), "cafe unicode")
  assert.equal(fold("README.md"), "readme.md")
})

test("score: exact, prefix, word start, words, initials, inside, loose", () => {
  const order = [
    score("zed", "zed"),
    score("zed", "zed editor"),
    score("zed", "the zed"),
    score("editor zed", "zed the editor"),
    score("gc", "google chrome"),
    score("ome", "google chrome"),
    score("gogl", "google"),
  ]
  for (let i = 1; i < order.length; i++) assert.ok(order[i - 1] > order[i], `${i}: ${order}`)
  assert.ok(order[6] > 0 && order[6] < SURE)
  assert.equal(score("xyz", "google"), 0)
  assert.equal(score("", "google"), 0)
})

test("score: a shorter name wins within the prefix tier, and length never drops a tier", () => {
  assert.ok(score("fi", "files") > score("fi", "firefox"))
  assert.ok(score("a", "a" + "b".repeat(300)) > score("b", "a b"))
})

test("score: one letter only starts words", () => {
  assert.ok(score("f", "firefox") > 0)
  assert.ok(score("m", "system monitor") > 0)
  assert.equal(score("o", "firefox"), 0)
})

test("score: a later word start is found past an inner match", () => {
  assert.ok(score("art", "smart art") > score("art", "smart"))
})

test("score: scattered letters don't match", () => {
  assert.equal(score("fire", "fantastic interior rendering"), 0)
})

test("scoreAny: keywords match, below a name that fits as well", () => {
  assert.ok(scoreAny("browser", "firefox", ["web browser"]) > SURE)
  assert.ok(scoreAny("browser", "browser tools") > scoreAny("browser", "firefox", ["browser"]))
  // a loose match on a keyword is noise
  assert.equal(scoreAny("brwsr", "firefox", ["browser"]), 0)
})

test("scoreFile: folders count only when asked for", () => {
  const path = "/home/me/documents/trips/field notes.pdf"
  assert.equal(scoreFile("trips", "field notes.pdf", path, false), 0)
  assert.ok(scoreFile("trips", "field notes.pdf", path, true) >= SURE)
  assert.ok(scoreFile("trips notes", "field notes.pdf", path, true) > scoreFile("notes trips", "field notes.pdf", path, true))
  assert.ok(scoreFile("field", "field notes.pdf", path, true) > scoreFile("trips", "field notes.pdf", path, true))
})

test("Top keeps the best few in order and counts all", () => {
  const t = new Top<string>(2)
  t.add("c", 50)
  t.add("a", 90)
  t.add("b", 60)
  t.add("b2", 60)
  t.add("none", 0)
  assert.deepEqual(t.ranked.hits.map((h) => h.item), ["a", "b"])
  assert.equal(t.ranked.total, 4)
})

test("Top: guesses count only when nothing sure matches", () => {
  const t = new Top<string>(5)
  t.add("guess", 25, 24) // use can't turn a guess into a match
  assert.deepEqual([t.ranked.hits[0].item, t.ranked.total], ["guess", 1])
  assert.equal(t.ranked.sure, false)
  t.add("sure", 60)
  assert.deepEqual([t.ranked.hits.map((h) => h.item), t.ranked.total], [["sure"], 1])
})

test("learn: the pick for a query rises over a better match, and fades", () => {
  let picks: Picks = {}
  picks = learn(picks, " Fi ", "app:firefox", NOW)
  const at = (now: number) => score("fi", "firefox") + boost("app:firefox", "fi", {}, picks, now)
  assert.ok(at(NOW) > score("fi", "files"))
  assert.ok(at(NOW + 60 * DAY) < score("fi", "files"))
  assert.equal(boost("app:firefox", "fir", {}, picks, NOW), 0)
})

test("boost: use reorders a tier but doesn't cross one", () => {
  const store = { a: { n: 500, last: NOW } }
  assert.equal(boost("a", "x", store, {}, NOW), 8)
  assert.ok(score("ed", "the ed") + 8 < score("ed", "editor of long names"))
})

test("learn: bounded, newest queries kept", () => {
  let picks: Picks = {}
  for (let i = 0; i < 250; i++) picks = learn(picks, `q${i}`, "k", NOW + i)
  assert.equal(Object.keys(picks).length, 200)
  assert.ok(picks.q249 && !picks.q0)
  for (let i = 0; i < 9; i++) picks = learn(picks, "q249", `k${i}`, NOW + 300 + i)
  assert.equal(Object.keys(picks.q249).length, 4)
  assert.equal(learn(picks, "  ", "k", NOW), picks)
})

type It = { name: string; risky?: boolean }
const pool = (mode: string, items: [string, number, boolean?][], rest: Partial<Pool<It>> = {}): Pool<It> => ({
  mode, head: mode, show: 3, total: items.length,
  hits: items.map(([name, s, risky]) => ({ item: { name, risky }, score: s })),
  ...rest,
})

test("sections: top hit first, then each source without it", () => {
  const s = sections([
    pool("apps", [["Files", 99], ["Firefox", 98], ["Fish", 97], ["Finder", 96], ["Fig", 95]]),
    pool("files", [["fire.txt", 99]], { lean: -6, total: 12 }),
    pool("clips", [["fi", 110]], { noTop: true }),
    pool("actions", []),
  ])
  assert.deepEqual(s.map((x) => [x.head, x.items.map((i) => i.name), x.more]), [
    ["Top hit", ["Files"], undefined],
    ["apps", ["Firefox", "Fish", "Finder"], 1],
    ["files", ["fire.txt"], 11],
    ["clips", ["fi"], 0],
  ])
})

test("sections: a session-ender is never the top hit", () => {
  const s = sections([pool("actions", [["Restart", 110, true]]), pool("files", [["restart.sh", 90]], { lean: -6 })])
  assert.equal(s[0].items[0].name, "restart.sh")
  const alone = sections([pool("actions", [["Restart", 110, true]])])
  assert.deepEqual(alone.map((x) => x.head), ["actions"])
})

test("sections: a lead is the top hit and stays in no section", () => {
  const s = sections([pool("apps", [["12 monkeys", 99]])], { name: "444" })
  assert.deepEqual(s.map((x) => x.items[0].name), ["444", "12 monkeys"])
  assert.deepEqual(sections<It>([]), [])
})

test("firstSel: risky rows need their whole name", () => {
  const restart = { name: "Restart", risky: true, also: ["reboot"] }
  assert.equal(firstSel(restart, "rest"), -1)
  assert.equal(firstSel(restart, "Restart "), 0)
  assert.equal(firstSel(restart, "reboot"), 0)
  assert.equal(firstSel({ name: "Files" }, "f"), 0)
  assert.equal(firstSel(undefined, "f"), -1)
})

test("keepSel: late results keep a row the user moved to", () => {
  assert.equal(keepSel(["new", "a", "b"], { id: "b", at: 1 }, true, 0), 2)
  assert.equal(keepSel(["new", "a", "b"], { id: "a", at: 0 }, false, 0), 0)
  assert.equal(keepSel(["a", "b", "c"], { id: "gone", at: 1 }, true, 0), 1)
  assert.equal(keepSel(["a"], { id: "gone", at: 1 }, true, 0), 0)
  assert.equal(keepSel([], { id: "gone", at: 1 }, true, -1), -1)
})

test("completion", () => {
  assert.equal(completion("fir", "Firefox"), "efox")
  assert.equal(completion("fox", "Firefox"), "")
  assert.equal(completion("Firefox", "Firefox"), "")
  assert.equal(completion("", "Firefox"), "")
})

test("remember: newest first, once each, bounded", () => {
  assert.deepEqual(remember(["zen", "tea"], "Tea "), ["Tea", "zen"])
  assert.deepEqual(remember(["zen"], "  "), ["zen"])
  let h: string[] = []
  for (let i = 0; i < 80; i++) h = remember(h, `q${i}`)
  assert.equal(h.length, 50)
})

test("linesOf and moveLine: a list wraps, a grid keeps its column", () => {
  const list = linesOf([{ items: [1] }, { items: [1, 2] }], 6)
  assert.deepEqual(list, [1, 1, 1])
  assert.equal(moveLine(list, 2, 1), 0)
  assert.equal(moveLine(list, 0, -1), 2)
  assert.equal(moveLine(list, -1, 1), 0)
  assert.equal(moveLine([], 0, 1), -1)
  // a short first section, then 8 apps: lines of 3, 6 and 2
  const grid = linesOf([{ items: [1, 2, 3], grid: true }, { items: Array(8).fill(0), grid: true }], 6)
  assert.deepEqual(grid, [3, 6, 2])
  assert.equal(moveLine(grid, 1, 1), 4)
  assert.equal(moveLine(grid, 8, 1), 10)
  assert.equal(moveLine(grid, 8, -1), 2)
  assert.equal(moveLine(grid, 10, 1), 10)
  assert.equal(moveLine(grid, 2, -1), 0)
})
