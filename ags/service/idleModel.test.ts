import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { idleConfig, idleState } from "./idleModel.ts"
import { DEFAULTS } from "./prefsModel.ts"

const GENERAL = `general {
    lock_cmd = test -x ~/.local/bin/tacet-lock && exec ~/.local/bin/tacet-lock; pidof hyprlock || hyprlock
    before_sleep_cmd = loginctl lock-session
    inhibit_sleep = 3
}
`
const DIM = `
listener {
    timeout = 150
    on-timeout = brightnessctl -s set 10%
    on-resume = brightnessctl -r
}
`
const LOCK = `
listener {
    timeout = 300
    on-timeout = loginctl lock-session
}
`
const SLEEP = `
listener {
    timeout = 600
    on-timeout = systemctl suspend
}
`

test("the defaults reproduce the hand-written hypridle.conf", () => {
  assert.equal(idleConfig(DEFAULTS), GENERAL + DIM + LOCK + SLEEP)
})

test("a timeout of 0 leaves its listener out", () => {
  assert.equal(idleConfig({ ...DEFAULTS, sleepAfter: 0 }), GENERAL + DIM + LOCK)
  assert.equal(idleConfig({ ...DEFAULTS, dimAfter: 0 }), GENERAL + LOCK + SLEEP)
})

test("Keep awake's file is the same without the timers", () => {
  const file = readFileSync(new URL("../../hypr/hypridle-awake.conf", import.meta.url), "utf8")
  assert.equal(file.replace(/^#.*\n/gm, ""), idleConfig({ dimAfter: 0, lockAfter: 0, sleepAfter: 0 }))
})

test("the running hypridle tells whether Keep awake is on", () => {
  assert.equal(idleState(""), "stopped")
  assert.equal(idleState("812 hypridle"), "timers")
  assert.equal(idleState("812 hypridle -c /home/x/.local/state/ags/hypridle.conf"), "timers")
  assert.equal(idleState("812 hypridle -c /home/x/.config/hypr/hypridle-awake.conf"), "awake")
})
