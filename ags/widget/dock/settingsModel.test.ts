import { test } from "node:test"
import assert from "node:assert/strict"
import { DEFAULTS, normalize } from "./configModel.ts"
import { patchFor, ROWS, sliderText, sliderValue } from "./settingsModel.ts"

test("every segment choice survives normalize unchanged", () => {
  for (const r of ROWS) {
    if (r.kind !== "segment") continue
    assert.ok(r.choices.length >= 2, r.key)
    for (const c of r.choices) {
      const out = normalize({ ...DEFAULTS, ...patchFor(r.key, c.value) })
      assert.equal(out[r.key], c.value, `${r.key}=${c.value}`)
    }
  }
})

test("every switch key is a boolean setting and flips through normalize", () => {
  for (const r of ROWS) {
    if (r.kind !== "switch") continue
    assert.equal(typeof DEFAULTS[r.key], "boolean", r.key)
    assert.equal(normalize({ ...DEFAULTS, ...patchFor(r.key, !DEFAULTS[r.key]) })[r.key], !DEFAULTS[r.key], r.key)
  }
})

test("a slider's range ends survive normalize, and a gated slider names a real switch", () => {
  const keys = new Set(ROWS.filter((r) => r.kind === "switch").map((r) => r.key))
  for (const r of ROWS) {
    if (r.kind !== "slider") continue
    for (const v of [r.min, r.max]) assert.equal(normalize({ ...DEFAULTS, ...patchFor(r.key, v) })[r.key], v, `${r.key}=${v}`)
    if (r.needs) assert.ok(keys.has(r.needs), r.key)
  }
})

test("the minimize effect is offered, between where a window goes and the click", () => {
  const i = ROWS.findIndex((r) => r.key === "minimizeEffect")
  assert.equal(ROWS[i - 1].key, "minimizeInto")
  assert.equal(ROWS[i + 1].key, "clickFocused")
  const row = ROWS[i]
  assert.deepEqual(row.kind === "segment" && row.choices.map((c) => c.value), ["genie", "scale", "none"])
})

test("slider positions snap: icon sizes to even px, magnification to 0.05, both clamped", () => {
  assert.equal(sliderValue("iconSize", 47.2), 48)
  assert.equal(sliderValue("iconSize", 5), 32)
  assert.equal(sliderValue("iconSize", 400), 96)
  assert.equal(sliderValue("magnification", 1.52), 1.5)
  assert.equal(sliderValue("magnification", 9), 2)
  assert.equal(sliderValue("magnification", 0), 1)
})

test("slider text", () => {
  assert.equal(sliderText("iconSize", 48), "48")
  assert.equal(sliderText("magnification", 1.5), "150%")
  assert.equal(sliderText("magnification", 2), "200%")
  assert.equal(sliderText("magnification", 1.05), "105%")
})
