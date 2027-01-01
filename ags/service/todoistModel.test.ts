import { test } from "node:test"
import assert from "node:assert/strict"
import { byDue, dayLabel, dueText, isLate, parseFilters, parsePage, plainTitle, splitQuery, without, type TodoistTask } from "./todoistModel.ts"

const raw = (over: object) => ({ id: "a1", content: "Buy milk", checked: false, priority: 1, due: null, deadline: null, ...over })
const page = (...results: object[]) => parsePage(JSON.stringify({ results, next_cursor: null }))!.tasks
const task = (over: Partial<TodoistTask>): TodoistTask => ({ id: "x", title: "x", dueDate: null, dueTime: null, priority: 1, fixed: false, ...over })

test("a comma splits a filter, an escaped one doesn't", () => {
  assert.deepEqual(splitQuery("overdue | today"), ["overdue | today"])
  assert.deepEqual(splitQuery("today , #Work & p1,"), ["today", "#Work & p1"])
  assert.deepEqual(splitQuery("#One\\, two, today"), ["#One\\, two", "today"])
  assert.deepEqual(splitQuery("  "), [])
})

test("markdown goes, plain text stays", () => {
  assert.equal(plainTitle("Read [the **docs**](https://x.y/z)"), "Read the docs")
  assert.equal(plainTitle("* **Now** do `it` and *that*"), "Now do it and that")
  assert.equal(plainTitle("2 * 3 * 4 in snake_case_name"), "2 * 3 * 4 in snake_case_name")
})

test("dates: whole day, floating time, fixed moment, deadline, none", () => {
  const [day, floating, fixed, deadline, none] = page(
    raw({ due: { date: "2026-12-28" } }),
    raw({ due: { date: "2026-12-28T15:00:00" } }),
    raw({ due: { date: "2026-12-28T15:00:00Z" } }),
    raw({ deadline: { date: "2026-12-30" } }),
    raw({}),
  )
  assert.deepEqual([day.dueDate, day.dueTime], ["2026-12-28", null])
  assert.deepEqual([floating.dueDate, floating.dueTime], ["2026-12-28", "15:00"])
  const d = new Date("2026-12-28T15:00:00Z")
  assert.equal(fixed.dueTime, `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`)
  assert.equal(deadline.dueDate, "2026-12-30")
  assert.equal(none.dueDate, null)
})

test("a page: done and broken tasks are dropped, the cursor is kept, anything else is null", () => {
  const got = parsePage(JSON.stringify({ results: [raw({}), raw({ checked: true }), { id: 3 }, null], next_cursor: "abc" }))
  assert.equal(got?.tasks.length, 1)
  assert.equal(got?.next, "abc")
  assert.equal(parsePage("<html>"), null)
  assert.equal(parsePage('{"error":"x"}'), null)
})

test("sorted by date, time, then priority; no date last", () => {
  const ids = byDue([
    task({ id: "none" }),
    task({ id: "today", dueDate: "2026-12-28" }),
    task({ id: "today-p1", dueDate: "2026-12-28", priority: 4 }),
    task({ id: "today-9", dueDate: "2026-12-28", dueTime: "09:00" }),
    task({ id: "late", dueDate: "2026-12-20" }),
  ]).map((t) => t.id)
  assert.deepEqual(ids, ["late", "today-9", "today-p1", "today", "none"])
})

test("late and due text", () => {
  const today = "2026-12-28"
  assert.equal(isLate(task({ dueDate: "2026-12-27" }), today), true)
  assert.equal(isLate(task({ dueDate: today }), today), false)
  assert.equal(isLate(task({}), today), false)
  assert.equal(dueText(task({ dueDate: today }), today), "Today")
  assert.equal(dueText(task({ dueDate: today, dueTime: "15:00" }), today), "15:00")
  assert.equal(dueText(task({ dueDate: "2026-12-29", dueTime: "15:00" }), today), "Tomorrow 15:00")
  assert.equal(dueText(task({}), today), "")
})

test("a task without a checkbox is marked", () => {
  assert.deepEqual(page(raw({ content: "* Reference" }), raw({ content: "*Really* do it" })).map((t) => t.fixed), [true, false])
})

test("a completed task leaves every list it is in", () => {
  const [a, b] = [task({ id: "a" }), task({ id: "b" })]
  const left = without([{ query: "p1", tasks: [a] }, { query: "today", tasks: [a, b] }], "a")
  assert.deepEqual(left.map((g) => g.tasks.map((t) => t.id)), [[], ["b"]])
})

test("saved filters in Todoist's order, without deleted ones", () => {
  const f = (id: string, item_order: number, is_deleted = false) => ({ id, name: id, query: "today", item_order, is_deleted })
  assert.deepEqual(parseFilters(JSON.stringify({ filters: [f("b", 2), f("gone", 0, true), f("a", 1)] }))?.map((x) => x.id), ["a", "b"])
  assert.equal(parseFilters("{}"), null)
})

test("dayLabel names the near days", () => {
  assert.equal(dayLabel("2026-12-01", "2026-12-01"), "Today")
  assert.equal(dayLabel("2026-12-02", "2026-12-01"), "Tomorrow")
  assert.equal(dayLabel("2026-11-30", "2026-12-01"), "Yesterday")
  assert.equal(dayLabel("2026-12-10", "2026-12-01"), "Thu 10 Dec")
})
