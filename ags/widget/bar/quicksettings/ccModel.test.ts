import { test } from "node:test"
import assert from "node:assert/strict"
import { glassModeFor, type HyprClient, type HyprMonitor } from "./ccModel.ts"

// 1920×1080 at 1.2: 1600×900 logical, a 50px bar; the column is x 1240..1600, y 50..650
const monitor: HyprMonitor = {
  name: "eDP-1",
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

test("a desktop widget under the column counts like a window", () => {
  // the desktop layer starts under the bar: these rects are relative to it
  const layers = {
    "eDP-1": { levels: { "1": [{ namespace: "desktop", x: 0, y: 50, w: 1600, h: 850 }] } },
  }
  const over = { x: 1200, y: 24, w: 336, h: 348 }
  const clear = { x: 900, y: 24, w: 162, h: 168 } // ends left of the column
  const below = { x: 1200, y: 640, w: 336, h: 168 } // starts under it
  const at = (w: typeof over[]) => glassModeFor([], [monitor], w, layers)
  assert.equal(at([over]), "regular")
  assert.equal(at([clear, below]), "full")
  // no desktop layer on the focused monitor: its widgets are on another screen
  assert.equal(glassModeFor([], [monitor], [over], {}), "full")
})

test("a column further in ignores what is right of it", () => {
  const right = (monitor.width / monitor.scale) + monitor.x
  const widget = { x: right - 100, y: 100, w: 80, h: 80 }
  const layers = { [monitor.name]: { levels: { "1": [{ namespace: "desktop", x: 0, y: 0, w: right, h: 1000 }] } } }
  assert.equal(glassModeFor([], [monitor], [widget], layers), "regular")
  assert.equal(glassModeFor([], [monitor], [widget], layers, { right: 150, w: 330, h: 450 }), "full")
})

test("a menu at the pointer: only what is under it counts, and only the bar may reserve space", () => {
  const menu = { right: 1000, w: 400, h: 300, top: 400 } // x 200..600, y 450..750
  const at = (c: HyprClient[], m: Partial<HyprMonitor> = {}) => glassModeFor(c, [{ ...monitor, ...m }], [], {}, menu)
  assert.equal(at([]), "full")
  assert.equal(at([client({ at: [100, 60], size: [600, 300] })]), "full") // ends above it
  assert.equal(at([client()]), "regular")
  assert.equal(at([], { reserved: [0, 50, 0, 70] }), "regular")
})
