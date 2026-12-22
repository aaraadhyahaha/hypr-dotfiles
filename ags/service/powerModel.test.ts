import { test } from "node:test"
import assert from "node:assert/strict"
import { ARM_GUARD, ARM_HOLD, opForKey, POWER_OPS, POWER, pressPower } from "./powerModel.ts"

test("lock and suspend run at once", () => {
  for (const op of ["lock", "suspend"] as const) assert.deepEqual(pressPower(op, null, 0), { run: true, armed: null })
})

test("whatever closes your apps needs a second press", () => {
  for (const op of ["logout", "reboot", "shutdown"] as const) {
    const first = pressPower(op, null, 1000)
    assert.deepEqual(first, { run: false, armed: { op, at: 1000 } })
    assert.equal(pressPower(op, first.armed, 1000 + ARM_GUARD).run, true)
    assert.equal(pressPower(op, first.armed, 1000 + ARM_HOLD).run, true)
  }
})

test("a double click only arms, and keeps the first press's time", () => {
  const armed = { op: "shutdown", at: 1000 } as const
  assert.deepEqual(pressPower("shutdown", armed, 1150), { run: false, armed })
})

test("too late arms again", () => {
  const r = pressPower("reboot", { op: "reboot", at: 0 }, ARM_HOLD + 1)
  assert.deepEqual(r, { run: false, armed: { op: "reboot", at: ARM_HOLD + 1 } })
})

test("another row's press never confirms this one", () => {
  const r = pressPower("shutdown", { op: "reboot", at: 0 }, 1000)
  assert.deepEqual(r, { run: false, armed: { op: "shutdown", at: 1000 } })
})

test("keys", () => {
  assert.equal(opForKey("p"), "shutdown")
  assert.equal(opForKey("Escape"), undefined)
  assert.equal(opForKey(null), undefined)
  assert.equal(new Set(POWER_OPS.map((op) => POWER[op].key)).size, POWER_OPS.length)
})
