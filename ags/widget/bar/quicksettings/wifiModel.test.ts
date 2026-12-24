import { test } from "node:test"
import assert from "node:assert/strict"
import { after, attemptText, type Attempt } from "./wifiModel.ts"

const a: Attempt = { ssid: "Home", fresh: true, failed: false }

test("joining says so until the network is up", () => {
  assert.equal(attemptText(a, "Home"), "Connecting…")
  assert.equal(attemptText(a, "Cafe"), null)
  assert.equal(after(a, "other", 0, null), a)
  assert.equal(after(a, "activated", 0, "Home"), null)
})

test("a wrong password is named", () => {
  const f = after(a, "failed", 7, "Home")
  assert.equal(f?.failed, "password")
  assert.match(attemptText(f, "Home")!, /password/)
  assert.equal(after(a, "failed", 5, null)?.failed, "other")
})

test("falling back to another network keeps the failure on screen", () => {
  const f = after(a, "failed", 7, "Home")
  assert.equal(after(f, "activated", 0, "Office"), f)
  assert.equal(after(f, "activated", 0, null), f)
  assert.equal(after(f, "activated", 0, "Home"), null)
})
