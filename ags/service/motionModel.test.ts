import { test } from "node:test"
import assert from "node:assert/strict"
import { byFilter, dayLabel, dueLabel, parseAgenda, type MotionTask } from "./motionModel.ts"

const raw = (id: string, dueDate: string, over: object = {}) => ({ id, title: id, done: false, dueDate, ...over })
const t = (id: string, dueDate: string, dueTime: string | null = null): MotionTask => ({ id, title: id, dueDate, dueTime })

test("parseAgenda flattens overdue then days in date order", () => {
  const got = parseAgenda(
    JSON.stringify({
      today: "2026-12-01",
      overdue: [raw("old", "2026-11-20")],
      days: { "2026-12-02": [raw("next", "2026-12-02")], "2026-12-01": [raw("now", "2026-12-01", { dueTime: "09:30" })] },
    }),
  )
  assert.deepEqual(got, [t("old", "2026-11-20"), t("now", "2026-12-01", "09:30"), t("next", "2026-12-02")])
})

test("parseAgenda drops done and malformed tasks and names blank ones", () => {
  const got = parseAgenda(
    JSON.stringify({
      overdue: [raw("done", "2026-11-20", { done: true }), { title: "no id" }, raw("undated", "soon"), null],
      days: { "2026-12-01": [raw("blank", "2026-12-01", { title: "  ", dueTime: "later" })] },
    }),
  )
  assert.deepEqual(got, [{ id: "blank", title: "Untitled task", dueDate: "2026-12-01", dueTime: null }])
})

test("parseAgenda rejects bodies that aren't an agenda", () => {
  assert.equal(parseAgenda("<html>"), null)
  assert.equal(parseAgenda("null"), null)
  assert.equal(parseAgenda('{"error":{"code":"unauthorized"}}'), null)
})

test("byFilter splits around the local day", () => {
  const f = byFilter([t("a", "2026-11-30"), t("b", "2026-12-01"), t("c", "2026-12-05")], "2026-12-01")
  assert.deepEqual([f.overdue, f.today, f.upcoming].map((l) => l.map((x) => x.id)), [["a"], ["b"], ["c"]])
})

test("dayLabel names the near days", () => {
  assert.equal(dayLabel("2026-12-01", "2026-12-01"), "Today")
  assert.equal(dayLabel("2026-12-02", "2026-12-01"), "Tomorrow")
  assert.equal(dayLabel("2026-11-30", "2026-12-01"), "Yesterday")
  assert.equal(dayLabel("2026-12-10", "2026-12-01"), "Thu 10 Dec")
})

test("dueLabel shows only the time for today, and the day otherwise", () => {
  assert.equal(dueLabel(t("a", "2026-12-01"), "2026-12-01"), "")
  assert.equal(dueLabel(t("a", "2026-12-01", "09:30"), "2026-12-01"), "09:30")
  assert.equal(dueLabel(t("a", "2026-12-02", "09:30"), "2026-12-01"), "Tomorrow · 09:30")
  assert.equal(dueLabel(t("a", "2026-12-10"), "2026-12-01"), "Thu 10 Dec")
})
