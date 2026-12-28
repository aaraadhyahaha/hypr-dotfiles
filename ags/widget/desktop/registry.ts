import { Gtk } from "ags/gtk4"
import { entry } from "./catalog"
import type { Config, WidgetProps } from "./widgets/types"
import Calendar from "./widgets/Calendar"
import Clock from "./widgets/Clock"
import Countdown, { editCountdown } from "./widgets/Countdown"
import Goal, { editGoal } from "./widgets/Goal"
import Motion from "./widgets/Motion"
import Note from "./widgets/Note"
import System from "./widgets/System"
import Todoist, { editTodoist } from "./widgets/Todoist"

// kind → how to draw it (and edit it). What each kind *is* (name, sizes…) lives in catalog.ts.

type Render = (p: WidgetProps) => unknown
type Editor = (anchor: Gtk.Widget, config: Config, set: (c: Config) => void) => void

const RENDER: Record<string, Render> = {
  motion: Motion,
  todoist: Todoist,
  clock: Clock,
  calendar: Calendar,
  system: System,
  note: Note,
  goal: Goal,
  countdown: Countdown,
}

const EDIT: Record<string, Editor> = {
  goal: editGoal,
  countdown: editCountdown,
  todoist: editTodoist,
}

export function render(kind: string, p: WidgetProps): Gtk.Widget {
  const r = RENDER[kind]
  if (r) return r(p) as Gtk.Widget
  const l = new Gtk.Label({ label: entry(kind)?.name ?? kind, hexpand: true, vexpand: true })
  l.add_css_class("dw-sub")
  return l
}

export const editorFor = (kind: string): Editor | undefined => EDIT[kind]
