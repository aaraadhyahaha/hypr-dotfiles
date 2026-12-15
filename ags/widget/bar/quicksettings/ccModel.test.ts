import { test } from "node:test"
import assert from "node:assert/strict"
import { glassModeFor, type HyprClient, type HyprMonitor } from "./ccModel.ts"

// 1920×1080 at 1.2: 1600×900 logical, a 50px bar; the column is x 1240..1600, y 50..650
const monitor: HyprMonitor = {
  focused: true,
  x: 0,
  y: 0,
  width: 1920,
  height: 1080,
  scale: 1.2,
  transform: 0,
  reserved: [0, 50, 0, 0],
  activeWorkspace: { id: 1 },
  specialWorkspace: { name: "" },
}

const client = (over: Partial<HyprClient> = {}): HyprClient => ({
  at: [100, 100],
  size: [600, 400],
  floating: true,
  fullscreen: 0,
  mapped: true,
  hidden: false,
  pinned: false,
  workspace: { id: 1 },
  ...over,
})

const mode = (c: HyprClient[], m: Partial<HyprMonitor> = {}) =>
  glassModeFor(c, [{ ...monitor, ...m }])

test("bare desktop is full", () => assert.equal(mode([]), "full"))

test("a floating window clear of the column keeps full", () => {
  assert.equal(mode([client()]), "full")
  assert.equal(mode([client({ at: [1300, 660] })]), "full") // below it
  assert.equal(mode([client({ at: [640, 100] })]), "full") // ends at its left edge
})

test("a floating window over the column is regular", () =>
  assert.equal(mode([client({ at: [700, 100] })]), "regular"))

test("a tiled or fullscreen window anywhere is regular", () => {
  assert.equal(mode([client({ floating: false })]), "regular")
  assert.equal(mode([client({ fullscreen: 2 })]), "regular")
})

test("windows that aren't visible don't count", () => {
  const tiled = { floating: false }
  assert.equal(mode([client({ ...tiled, workspace: { id: 2 } })]), "full")
  assert.equal(mode([client({ ...tiled, hidden: true })]), "full")
  assert.equal(mode([client({ ...tiled, mapped: false })]), "full")
})

test("a pinned window counts from any workspace, only over the column", () => {
  const pinned = { pinned: true, workspace: { id: 2 } }
  assert.equal(mode([client(pinned)]), "full")
  assert.equal(mode([client({ ...pinned, at: [1300, 100] })]), "regular")
})

test("a visible special workspace is regular", () =>
  assert.equal(
    mode([], { specialWorkspace: { name: "special:magic" } }),
    "regular",
  ))

test("only the focused monitor is read, at its offset and rotation", () => {
  const other = { ...monitor, focused: false, activeWorkspace: { id: 2 } }
  // turned monitor to the right of the first: 900 wide, so the column is x 2140..2500
  const turned = { ...monitor, x: 1600, transform: 1 }
  const at = (x: number) => [client({ at: [x, 100], size: [100, 100] })]
  assert.equal(glassModeFor(at(2200), [other, turned]), "regular")
  assert.equal(glassModeFor(at(1900), [other, turned]), "full")
})

test("no focused monitor is regular", () =>
  assert.equal(glassModeFor([], []), "regular"))
