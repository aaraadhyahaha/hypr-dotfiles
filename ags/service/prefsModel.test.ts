import { test } from "node:test"
import assert from "node:assert/strict"
import { DEFAULTS, normalize, parse } from "./prefsModel.ts"

test("a missing or broken file gives the defaults", () => {
  for (const t of [null, "", "{", "null", "[]"]) assert.deepEqual(parse(t), DEFAULTS)
})

test("good values survive, bad ones fall back or are clamped", () => {
  const p = normalize({ scale: 1.25, nightK: 100, pointerSpeed: 3, naturalScroll: "no", sleepAfter: 0 })
  assert.equal(p.scale, 1.25)
  assert.equal(p.nightK, 2500)
  assert.equal(p.pointerSpeed, 1)
  assert.equal(p.naturalScroll, true)
  assert.equal(p.sleepAfter, 0)
  assert.equal(normalize({ scale: 1.3 }).scale, DEFAULTS.scale)
})

test("the menu bar's switches: CPU and memory are off until asked for", () => {
  const d = normalize({})
  assert.deepEqual([d.barSound, d.barBluetooth, d.barBatteryPercent, d.barDate, d.barCpu, d.barMemory], [true, true, true, true, false, false])
  const p = parse('{"barCpu": true, "barSound": false, "barDate": 0}')
  assert.deepEqual([p.barCpu, p.barSound, p.barDate], [true, false, true])
  assert.ok(Object.values(p).every((v) => typeof v !== "object"), "the file stays flat")
})
