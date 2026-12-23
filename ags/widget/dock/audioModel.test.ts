import assert from "node:assert/strict"
import { test } from "node:test"
import { ancestors, discRect, fired, glyphPx, hintsOf, hitRect, hold, IDLE, isShell, matchStream, muteNext, pidOf, ppidOfStat, soundOf } from "./audioModel.ts"

const on = { running: true, muted: false }
const off = { running: false, muted: false }
const quiet = { running: false, muted: true }

test("an app is playing while one unmuted stream runs, muted while one is muted", () => {
  assert.equal(soundOf([]), null)
  assert.equal(soundOf([off]), null)
  assert.equal(soundOf([off, on]), "playing")
  assert.equal(soundOf([quiet, on]), "playing")
  assert.equal(soundOf([quiet, off]), "muted")
  assert.equal(soundOf([{ running: true, muted: true }]), "muted")
})

test("a click mutes them all unless all are", () => {
  assert.equal(muteNext([on, quiet]), true)
  assert.equal(muteNext([quiet, quiet]), false)
})

test("a blip never shows: the sound must outlast the show timer", () => {
  const waiting = hold(IDLE, "playing", 1)
  assert.deepEqual(waiting, { shown: null, wait: "show" })
  assert.deepEqual(hold(waiting, null, 0), IDLE)
  assert.deepEqual(fired(waiting, "playing"), { shown: "playing", wait: null })
})

test("it lingers after the sound stops, and a new track cancels that", () => {
  const up = { shown: "playing" as const, wait: null }
  const leaving = hold(up, null, 1)
  assert.deepEqual(leaving, { shown: "playing", wait: "hide" })
  assert.deepEqual(hold(leaving, "playing", 1), up)
  assert.deepEqual(fired(leaving, null), IDLE)
})

test("mute swaps at once; unmuting a silent stream drops the slash", () => {
  const muted = hold({ shown: "playing", wait: null }, "muted", 1)
  assert.deepEqual(muted, { shown: "muted", wait: null })
  assert.equal(hold(muted, null, 1).shown, "playing")
  assert.equal(hold(muted, null, 0).shown, "muted")
})

test("hints: portal, id, binary, name; engines name nothing", () => {
  assert.deepEqual(hintsOf({ "application.name": "Spotify", "application.process.binary": "spotify" }), ["spotify", "Spotify"])
  assert.deepEqual(hintsOf({ "application.name": "Chromium", "application.process.binary": "electron" }), [])
  assert.deepEqual(hintsOf({ "application.name": "Chromium", "application.process.binary": "Discord" }), ["Discord"])
  assert.deepEqual(hintsOf({ "application.name": "Chromium", "application.process.binary": "chromium" }), ["chromium", "Chromium"])
  assert.deepEqual(hintsOf({ "application.process.binary": "python3.12" }), [])
})

test("the pid is the client's own, never the pulse server's or a sandbox's", () => {
  assert.equal(pidOf({ "application.process.id": 50, "pipewire.sec.pid": "50" }), 50)
  assert.equal(pidOf({ "pipewire.sec.pid": "9", "client.api": "pipewire-pulse" }), null)
  assert.equal(pidOf({ "application.process.id": 2, "pipewire.sec.pid": 70, "pipewire.access": "flatpak" }), 70)
  assert.equal(pidOf({}), null)
})

test("ancestors end short of init", () => {
  const parents: Record<number, number> = { 30: 20, 20: 10, 10: 1 }
  assert.deepEqual(ancestors(30, (p) => parents[p] ?? null), [30, 20, 10])
  assert.deepEqual(ancestors(null, () => 1), [])
  assert.equal(ppidOfStat("12 (a) b) c) S 7 12 12 0"), 7)
})

test("matching: name first, else the nearest process with windows", () => {
  const windows = new Map([[10, new Set(["kitty"])], [20, new Set(["mpv"])], [40, new Set(["a", "b"])]])
  assert.equal(matchStream("spotify", [20], windows, 5), "spotify")
  assert.equal(matchStream(null, [30, 20, 10], windows, 5), "mpv")
  assert.equal(matchStream(null, [30, 10], windows, 5), "kitty")
  assert.equal(matchStream(null, [30], windows, 5), null)
  assert.equal(matchStream(null, [40, 10], windows, 5), null) // unsure: not the parent's either
  assert.equal(matchStream(null, [30, 5, 10], windows, 5), null) // the shell's child
})

test("the shell's own streams", () => {
  assert.equal(isShell({}, 5, 5), true)
  assert.equal(isShell({ "application.name": "ags" }, 8, 5), true)
  assert.equal(isShell({ "application.name": "mpv" }, 8, 5), false)
})

test("the disc mirrors the badge and keeps clear of a wide one", () => {
  const icon = { x: 100, y: 50, w: 48, h: 48 }
  assert.deepEqual(discRect(icon, 16, 4, null, 4), { x: 96, y: 46, w: 16, h: 16 })
  assert.equal(discRect(icon, 16, 4, 124, 4).x, 96)
  assert.equal(discRect(icon, 16, 4, 110, 4).x, 90)
})

test("22px to hit around a 16px disc; the glyph fills 0.72 of it", () => {
  assert.deepEqual(hitRect({ x: 10, y: 10, w: 16, h: 16 }), { x: 7, y: 7, w: 22, h: 22 })
  assert.equal(glyphPx(16, { w: 24, h: 20 }, 32), (32 * 0.72 * 16) / 24)
})
