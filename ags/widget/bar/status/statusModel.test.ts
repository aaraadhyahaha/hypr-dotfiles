import { test } from "node:test"
import assert from "node:assert/strict"
import { bars, batteryNote, keepOrder, limitText, scrolled } from "./statusModel.ts"

test("scrolling moves the volume a step and stops at the ends", () => {
  assert.equal(scrolled(0.5, 1), 0.45)
  assert.equal(scrolled(0.5, -1), 0.55)
  assert.equal(scrolled(0.02, 1), 0)
  assert.equal(scrolled(0.98, -1), 1)
})

test("a boosted volume comes down a step and never jumps to 100%", () => {
  assert.equal(scrolled(1.2, 1), 1.15)
  assert.equal(scrolled(1.2, -1), 1.2)
})

test("bars follow the strength", () => {
  assert.deepEqual([90, 50, 10].map(bars), ["wifi", "wifi_2_bar", "wifi_1_bar"])
})

test("keepOrder leaves rows where they are, adds new ones at the end and holds a place for one that left", () => {
  const seen: string[] = []
  const order = (s: string) => keepOrder(seen, [...s], (c) => c).join("")
  assert.equal(order("abc"), "abc")
  assert.equal(order("cab"), "abc")
  assert.equal(order("dca"), "acd")
  assert.equal(order("dcba"), "abcd")
})

test("batteryNote names the source and the time left", () => {
  const b = { charging: false, full: false, discharging: false, toEmpty: 0, toFull: 0 }
  assert.equal(batteryNote({ ...b, discharging: true, toEmpty: 15000 }), "Power source: Battery\n4 hr 10 min left")
  assert.equal(batteryNote({ ...b, discharging: true }), "Power source: Battery")
  assert.equal(batteryNote({ ...b, charging: true, toFull: 1500 }), "Power source: Power Adapter\n25 min to full")
  assert.equal(batteryNote({ ...b, full: true }), "Power source: Power Adapter\nFully charged")
  assert.equal(batteryNote({ ...b, toEmpty: 5e6 }), "Power source: Power Adapter\nNot charging")
})

test("limitText leaves out a limit it doesn't know", () => {
  assert.equal(limitText(80), "Limit Charge to 80%")
  assert.equal(limitText(100), "Limit Charge")
  assert.equal(limitText(0), "Limit Charge")
})
