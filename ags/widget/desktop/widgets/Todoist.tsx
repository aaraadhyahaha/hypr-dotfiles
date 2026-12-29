import { Gtk } from "ags/gtk4"
import { onCleanup } from "ags"
import GLib from "gi://GLib"
import Pango from "gi://Pango"
import { openTodoist, refreshFilters, savedFilters, tick, ticks, watchFilter, type Feed } from "../../../service/todoist"
import { dueText, isLate, splitQuery, type TodoistTask } from "../../../service/todoistModel"
import { bloomRow } from "../../common/bloom"
import { isoDay } from "../dates"
import { editing } from "../state"
import { box, label, onNewDay } from "./common"
import { editorPopover, field } from "./editor"
import type { Config, WidgetProps } from "./types"

// The tasks of one Todoist filter, drawn as one of the menu bar's menus: the same card, head, rows and
// selection (`.mb-*` in _barmenu.scss). Each widget has its own filter, so two can sit side by side.
// A click on a row's circle completes the task; on the rest of the row it opens it in Todoist, and on the
// card Todoist itself.

const TYPED_MS = 600 // the filter is being typed: wait before asking Todoist
const CIRCLE_W = 28 // the circle and the room round it, from the row's left edge
const LIST_MAX = 168 // six saved filters, then the form's list scrolls

const PROBLEM: Record<Exclude<Feed["problem"], null>, string> = {
  locked: "Keyring is locked",
  "no-token": "Connect Todoist: run ~/.config/ags/scripts/todoist-login.sh in a terminal.",
  auth: "Todoist signed this widget out. Run ~/.config/ags/scripts/todoist-login.sh again.",
  query: "Todoist can't read this filter. Right-click and choose Edit Widget… to change it.",
  offline: "Can't reach Todoist. Will try again shortly.",
  error: "Todoist didn't answer. Will try again shortly.",
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "")
const sign = (name: string, cls = "") => label(name, `mb-i ${cls}`, { xalign: 0.5 })
const heading = (query: string) => query.replace(/\\,/g, ",").replace(/^./, (c) => c.toUpperCase())

export default function Todoist(p: WidgetProps) {
  let today = isoDay(new Date())
  let feed: Feed = { groups: null, problem: null }
  let under: string | null = null // the task under the pointer
  let onCircle = false // and whether that is on its circle

  const title = label("", "mb-text", { hexpand: true, ellipsize: Pango.EllipsizeMode.END })
  const count = label("", "mb-reading")
  const list = box("", true, 0, [], { valign: Gtk.Align.START })
  // scrolls as a long menu does: no bar
  const scroll = new Gtk.ScrolledWindow({
    child: list,
    hscrollbarPolicy: Gtk.PolicyType.NEVER,
    vscrollbarPolicy: Gtk.PolicyType.EXTERNAL,
    vexpand: true,
    focusable: false,
  })

  const Row = (t: TodoistTask) => {
    const name = label(t.title, "mb-text", { hexpand: true, ellipsize: Pango.EllipsizeMode.END, hasTooltip: true })
    // only a name that is cut off has more to say
    name.connect("query-tooltip", (_l, _x, _y, _k, tip: Gtk.Tooltip) => {
      tip.set_text(t.title)
      return name.get_layout().is_ellipsized()
    })
    const state = ticks.peek().get(t.id)
    const ticked = state === "waiting" || state === "sending"
    const circle = sign("", "mb-lead")
    const draw = (over: boolean) => (circle.label = ticked || over ? "check_circle" : t.fixed ? "" : "radio_button_unchecked")
    draw(false)
    const row = box("mb-row", false, 0, [circle, name])
    if (t.priority === 4) row.append(box("mb-tail", false, 0, [sign("flag")])) // p1
    const end = state === "waiting" ? "Undo" : ticked ? "" : state === "failed" ? "Not saved" : dueText(t, today)
    if (end) row.append(label(end, "mb-end"))
    if (ticked) row.add_css_class("ticked")
    else if (state === "failed" || isLate(t, today)) row.add_css_class("late")
    if (p.preview) return row
    const pointer = new Gtk.EventControllerMotion()
    const at = (_c: unknown, x: number) => {
      if (editing.get()) return
      under = t.id
      onCircle = !t.fixed && x < CIRCLE_W
      draw(onCircle) // the circle shows its tick before it is clicked
      row.add_css_class("sel")
    }
    pointer.connect("enter", at)
    pointer.connect("motion", at)
    pointer.connect("leave", () => {
      if (under === t.id) under = null
      draw(false)
      row.remove_css_class("sel")
    })
    row.add_controller(pointer)
    return row
  }

  const note = (text: string) => list.append(label(text, "mb-note", { wrap: true }))

  const render = () => {
    const at = scroll.vadjustment.value
    under = null
    for (let c = list.get_first_child(); c; c = list.get_first_child()) list.remove(c)
    const { groups, problem } = feed
    count.label = ""
    // a sign-in or filter problem outranks old tasks; a network blip doesn't
    if (problem === "no-token" || problem === "auth" || problem === "query") return note(PROBLEM[problem])
    if (!groups) return note(problem ? PROBLEM[problem] : "Loading…")
    if (!groups.length) return note("No filter yet. Right-click and choose Edit Widget… to pick one.")

    const filled = groups.filter((g) => g.tasks.length)
    count.label = String(new Set(filled.flatMap((g) => g.tasks.map((t) => t.id))).size) // a task can be in two lists
    if (!filled.length) return list.append(box("mb-row off", false, 0, [label("No Tasks", "mb-text")]))
    filled.forEach((g, i) => {
      if (i) list.append(box("mb-hr"))
      if (groups.length > 1) list.append(label(heading(g.query), "mb-label", { ellipsize: Pango.EllipsizeMode.END }))
      for (const t of g.tasks) list.append(Row(t))
    })
    scroll.vadjustment.value = at // a refresh must not move the list
  }

  // ── its filter ────────────────────────────────────────────────────────────
  let query: string | null = null
  let stop = () => {}
  let typed = 0
  const watch = () => {
    stop()
    query = str(p.config.get().filter)
    scroll.vadjustment.value = 0
    stop = watchFilter(query, p.live, (f) => {
      feed = f
      render()
    })
  }
  const follow = () => {
    const { title: name, filter } = p.config.get()
    title.label = str(name) || str(filter) || "Todoist"
    if (typed) GLib.source_remove(typed)
    typed = 0
    if (query === null) return watch()
    if (str(filter) === query) return
    typed = GLib.timeout_add(GLib.PRIORITY_DEFAULT, TYPED_MS, () => {
      typed = 0
      watch()
      return GLib.SOURCE_REMOVE
    })
  }
  follow()
  onCleanup(p.config.subscribe(follow))
  onCleanup(() => {
    if (typed) GLib.source_remove(typed)
    stop()
  })
  onNewDay(() => {
    today = isoDay(new Date())
    render()
  })

  onCleanup(ticks.subscribe(render))
  p.onActivate(() => {
    // a ticked row is one big Undo
    if (under && (onCircle || ticks.peek().get(under) === "waiting")) tick(under)
    else openTodoist(under ?? undefined)
  })
  return box("", true, 0, [box("mb-head", false, 0, [title, count]), box("mb-hr"), scroll], { hexpand: true, vexpand: true })
}

// a name and a filter to type, or one of the filters saved in Todoist
export function editTodoist(anchor: Gtk.Widget, config: Config, set: (c: Config) => void) {
  const name = field("Name", str(config.title), (v) => set({ title: v }), "Today")
  const filter = field("Filter", str(config.filter), (v) => set({ filter: v }), "today | overdue, #Work & p1")
  const write = (f: Gtk.Widget, text: string) => ((f.get_last_child() as Gtk.Entry).text = text)

  const saved = savedFilters.get().filter((f) => splitQuery(f.query).length)
  refreshFilters() // for the next time: a form must not grow under the pointer
  const fields: Gtk.Widget[] = [name, filter]
  if (saved.length) {
    const rows = box("", true, 0, saved.map((f) =>
      bloomRow({
        text: f.name,
        icon: "search",
        onClick: () => {
          write(name, f.name)
          write(filter, f.query)
        },
      }),
    ))
    const scroll = new Gtk.ScrolledWindow({
      child: rows,
      hscrollbarPolicy: Gtk.PolicyType.NEVER,
      propagateNaturalHeight: true,
      maxContentHeight: LIST_MAX,
      focusable: false,
    })
    fields.push(box("dw-field-row", true, 4, [label("Saved in Todoist", "dw-field-name bloom-bare"), scroll]))
  }
  return editorPopover(anchor, "Todoist", fields)
}
