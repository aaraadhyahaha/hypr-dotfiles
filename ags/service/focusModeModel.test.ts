import assert from "node:assert/strict"
import test from "node:test"
import { clampFloat, floatsToClamp, hasReserved, monitorUsableArea, parseGapsOut, type ClientInfo, type MonitorInfo } from "./focusModeModel.ts"

const gaps12 = { top: 12, right: 12, bottom: 12, left: 12 }
const edp1: MonitorInfo = {
  id: 0,
  x: 0,
  y: 0,
  width: 1920,
  height: 1080,
  scale: 1.5,
  transform: 0,
  reserved: [0, 50, 0, 0],
}

const win = (over: Partial<ClientInfo> = {}): ClientInfo => ({
  address: "0x1",
  monitor: 0,
  at: [12, 12],
  size: [360, 560],
  floating: true,
  mapped: true,
  hidden: false,
  fullscreen: 0,
  workspace: { id: 2, name: "2" },
  ...over,
})

test("parseGapsOut handles CSS 1/2/3/4 shorthand and bad input", () => {
  assert.deepEqual(parseGapsOut("12"), { top: 12, right: 12, bottom: 12, left: 12 })
  assert.deepEqual(parseGapsOut("10 20"), { top: 10, right: 20, bottom: 10, left: 20 })
  assert.deepEqual(parseGapsOut("1 2 3"), { top: 1, right: 2, bottom: 3, left: 2 })
  assert.deepEqual(parseGapsOut("1 2 3 4"), { top: 1, right: 2, bottom: 3, left: 4 })
  assert.deepEqual(parseGapsOut(""), { top: 0, right: 0, bottom: 0, left: 0 })
  assert.deepEqual(parseGapsOut(null), { top: 0, right: 0, bottom: 0, left: 0 })
})

test("monitorUsableArea accounts for fractional scale, reserved area, gaps, and rotation", () => {
  assert.deepEqual(monitorUsableArea(edp1, gaps12), { x: 12, y: 62, w: 1256, h: 646 })
  const rotated: MonitorInfo = { ...edp1, transform: 1, reserved: [0, 50, 0, 66] }
  // 1080/1.5 = 720 wide, 1920/1.5 = 1280 tall
  assert.deepEqual(monitorUsableArea(rotated, gaps12), { x: 12, y: 62, w: 696, h: 1140 })
})

test("shifts Continuum-like window out from under the top bar while keeping its size", () => {
  assert.deepEqual(clampFloat(win({ at: [12, 12], size: [360, 560] }), edp1, gaps12), {
    address: "0x1",
    x: 12,
    y: 62,
    w: 360,
    h: 560,
    move: true,
    resize: false,
  })
})

test("leaves floating windows clear of reserved strips and monitor edges untouched", () => {
  assert.equal(clampFloat(win({ at: [460, 80], size: [360, 560] }), edp1, gaps12), null)
  // resting inside the 12px gap, still completely below the 50px bar
  assert.equal(clampFloat(win({ at: [4, 54], size: [360, 560] }), edp1, gaps12), null)
})

test("shifts up before shrinking when a bottom dock reserves space", () => {
  const withDock: MonitorInfo = { ...edp1, reserved: [0, 50, 0, 66] } // usable: y=62, h=580 (bottom=642)
  // fits vertically: shift up only
  assert.deepEqual(clampFloat(win({ at: [100, 120], size: [360, 560] }), withDock, gaps12), {
    address: "0x1",
    x: 100,
    y: 82,
    w: 360,
    h: 560,
    move: true,
    resize: false,
  })
  // too tall after bar + dock: shrink to usable height and place at top
  assert.deepEqual(clampFloat(win({ at: [12, 12], size: [360, 696] }), withDock, gaps12), {
    address: "0x1",
    x: 12,
    y: 62,
    w: 360,
    h: 580,
    move: true,
    resize: true,
  })
})

test("clamps side dock and multi-monitor offsets", () => {
  const sideMon: MonitorInfo = { id: 1, x: 1280, y: 0, width: 1280, height: 720, scale: 1, reserved: [66, 50, 0, 0] }
  assert.deepEqual(clampFloat(win({ monitor: 1, at: [1292, 80], size: [400, 300] }), sideMon, gaps12), {
    address: "0x1",
    x: 1358,
    y: 80,
    w: 400,
    h: 300,
    move: true,
    resize: false,
  })
})

test("skips tiled, unmapped, hidden, fullscreen, maximized, and dock-minimized windows", () => {
  assert.equal(clampFloat(win({ floating: false }), edp1, gaps12), null)
  assert.equal(clampFloat(win({ mapped: false }), edp1, gaps12), null)
  assert.equal(clampFloat(win({ hidden: true }), edp1, gaps12), null)
  assert.equal(clampFloat(win({ fullscreen: 1 }), edp1, gaps12), null)
  assert.equal(clampFloat(win({ fullscreen: 2 }), edp1, gaps12), null)
  assert.equal(clampFloat(win({ workspace: { id: -98, name: "special:dockmin" } }), edp1, gaps12), null)
})

test("hasReserved and floatsToClamp work across monitors", () => {
  assert.equal(hasReserved([{ ...edp1, reserved: [0, 0, 0, 0] }]), false)
  assert.equal(hasReserved([edp1]), true)
  const actions = floatsToClamp(
    [win({ address: "0xa", at: [12, 12] }), win({ address: "0xb", at: [460, 80] }), win({ address: "0xc", monitor: 99 })],
    [edp1],
    gaps12,
  )
  assert.deepEqual(actions.map((a) => a.address), ["0xa"])
})
