import { Gdk, Gtk } from "ags/gtk4"
import { createState, onCleanup } from "ags"
import Pango from "gi://Pango"
import { motionProblem, motionTasks, openMotion, useMotion } from "../../../service/motion"
import { FILTERS, byFilter, dueLabel, type Filter, type MotionTask } from "../../../service/motionModel"
import { MOTION } from "../../common/motion"
import { isoDay } from "../dates"
import { editing } from "../state"
import { EmptyState, SeverityDot, box, label, onNewDay } from "./common"
import type { WidgetProps } from "./types"

// Your open Motion tasks behind three filters: Overdue, Today, Upcoming. The list scrolls.
// Read-only; a row opens Motion in the browser. The filter isn't saved: the widget opens on Today.

const CLEAR: Record<Filter, [string, string]> = {
  overdue: ["Nothing overdue", "You're all caught up."],
  today: ["Nothing due today", "Enjoy the free day."],
  upcoming: ["Nothing coming up", "The next two weeks are clear."],
}

export default function Motion(p: WidgetProps) {
  useMotion(p.live)
  const act = (fn: () => void) => () => {
    if (!p.preview && !editing.get()) fn()
  }

  let today = isoDay(new Date())
  const [filter, setFilter] = createState<Filter>("today")

  const header = box("dw-tasks-header", false, 8, [label("MOTION", "dw-eyebrow", { hexpand: true })])

  // ── filters ───────────────────────────────────────────────────────────────
  const chips = FILTERS.map((f) => {
    const text = label(f.name, "", { xalign: 0.5 })
    const b = new Gtk.Button({ child: text, canFocus: false, focusOnClick: false })
    b.add_css_class("dw-motion-chip")
    b.connect("clicked", act(() => setFilter(f.id)))
    return { ...f, b, text }
  })
  const filters = box("dw-nodrag", false, 4, chips.map((c) => c.b))

  // ── list ──────────────────────────────────────────────────────────────────
  const list = box("dw-task-list", true, p.size === "l" ? 4 : 2, [], { valign: Gtk.Align.START })
  const scroll = new Gtk.ScrolledWindow({
    child: list,
    hscrollbarPolicy: Gtk.PolicyType.NEVER,
    vscrollbarPolicy: Gtk.PolicyType.AUTOMATIC,
    vexpand: true,
  })
  scroll.focusable = false
  scroll.add_css_class("dw-motion-scroll")

  const stack = new Gtk.Stack({ transitionType: Gtk.StackTransitionType.CROSSFADE, transitionDuration: MOTION.base, vexpand: true })
  const clear = new Gtk.Stack()
  for (const f of FILTERS) clear.add_named(EmptyState("", ...CLEAR[f.id]), f.id)
  stack.add_named(scroll, "list")
  stack.add_named(clear, "clear")
  stack.add_named(EmptyState("", "Connect Motion", "Run ~/.config/ags/scripts/motion-login.sh"), "no-token")
  stack.add_named(EmptyState("", "Signed out", "Run scripts/motion-login.sh again."), "auth")
  stack.add_named(EmptyState("\u{f05aa}", "Can't reach Motion", "Will try again shortly."), "offline")
  stack.add_named(EmptyState("", "Motion didn't answer", "Will try again shortly."), "error")
  stack.add_named(EmptyState("", "Loading…"), "loading")

  // dot: red when overdue; the right column says when it's due
  const Row = (t: MotionTask) => {
    const row = box("dw-task-row", false, 8, [
      SeverityDot(t.dueDate < today ? 5 : 3),
      label(t.title, "dw-task-title", { ellipsize: Pango.EllipsizeMode.END, hexpand: true }),
      label(dueLabel(t, today), "dw-task-effort", { xalign: 1 }),
    ])
    row.tooltipText = t.title
    row.cursor = Gdk.Cursor.new_from_name("pointer", null)
    const click = new Gtk.GestureClick()
    click.connect("released", act(() => openMotion(filter.get() === "upcoming" ? "/upcoming" : "/")))
    row.add_controller(click)
    return row
  }

  const render = () => {
    const picked = filter.get()
    const all = motionTasks.get()
    const split = byFilter(all ?? [], today)
    for (const c of chips) {
      const n = split[c.id].length
      c.text.label = n ? `${c.name} ${n}` : c.name
      const flags = [["selected", c.id === picked], ["late", c.id === "overdue" && n > 0]] as const
      for (const [cls, on] of flags) {
        if (on) c.b.add_css_class(cls)
        else c.b.remove_css_class(cls)
      }
    }

    let ch
    while ((ch = list.get_first_child())) list.remove(ch)
    const problem = motionProblem.get()
    // a sign-in problem outranks stale data; a network blip doesn't
    if (problem === "no-token" || problem === "auth") return stack.set_visible_child_name(problem)
    if (!all) return stack.set_visible_child_name(problem ?? "loading")
    if (!split[picked].length) {
      clear.set_visible_child_name(picked)
      return stack.set_visible_child_name("clear")
    }
    for (const t of split[picked]) list.append(Row(t))
    stack.set_visible_child_name("list")
  }

  onCleanup(
    filter.subscribe(() => {
      scroll.vadjustment.value = 0
      render()
    }),
  )
  onCleanup(motionTasks.subscribe(render))
  onCleanup(motionProblem.subscribe(render))
  onNewDay(() => {
    today = isoDay(new Date())
    render()
  })
  render()

  return box(`dw-tasks dw-motion dw-motion-${p.size}`, true, 8, [header, filters, stack], { hexpand: true, vexpand: true })
}
