import { createState } from "ags"
import { Gtk } from "ags/gtk4"
import { pomodoro, dayKey } from "../../service/pomodoro"
import { canvas, fill, roundRect, shade, stroke } from "../desktop/widgets/draw"
import Icon from "../common/Icon"
import { HEAT_COLS as WEEKS, HEAT_ROWS, HEAT_GAP as GAP, heatAlpha, heatCell } from "./model"

const [streak, setStreak] = createState(pomodoro.streak)
pomodoro.subscribe(() => setStreak(pomodoro.streak))

export function Streak() {
  return (
    <box
      class="pomo-streak"
      spacing={4}
      valign={Gtk.Align.CENTER}
    >
      <Icon name="local_fire_department" fill class="pomo-streak-icon" />
      <label class="cc-title" label={streak.as((n) => String(n))} />
      <label class="cc-sub" label={streak.as((n) => (n === 1 ? "day" : "days"))} />
    </box>
  )
}

// content width of the 318px card (padding 16); cells stretch to the real width
const WIDTH = 286

// today against the daily goal, one segment per session
export function GoalBar() {
  const self = canvas(
    "pomo-goal",
    (s, w, h, c) => {
      const goal = Math.max(1, pomodoro.settings.goal)
      const gap = goal > 12 ? 2 : 4
      const seg = (w - gap * (goal - 1)) / goal
      for (let i = 0; i < goal; i++)
        fill(s, roundRect(i * (seg + gap), 0, seg, h, h / 2), shade(c, i < pomodoro.today.sessions ? c.alpha : 0.18))
    },
    { contentWidth: WIDTH, contentHeight: 5, hexpand: true, vexpand: false },
  )
  pomodoro.subscribe(() => self.queue_draw())
  return self
}

const startOfToday = (): Date => {
  const t = new Date()
  return new Date(t.getFullYear(), t.getMonth(), t.getDate())
}

function cellDate(col: number, row: number, today: Date): Date {
  const dow = (today.getDay() + 6) % 7
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  d.setDate(d.getDate() - dow - (WEEKS - 1 - col) * 7 + row)
  return d
}

export function Heatmap() {
  const self = canvas(
    "pomo-heat",
    (s, w, _h, c) => {
      const cell = heatCell(w)
      const pitch = cell + GAP
      const goal = Math.max(1, pomodoro.settings.goal)
      const today = startOfToday()
      const todayKey = dayKey(today)

      for (let col = 0; col < WEEKS; col++) {
        for (let row = 0; row < HEAT_ROWS; row++) {
          const d = cellDate(col, row, today)
          if (d.getTime() > today.getTime()) continue

          const key = dayKey(d)
          const n = pomodoro.days[key]?.sessions ?? 0
          const x = col * pitch
          const y = row * pitch

          fill(s, roundRect(x, y, cell, cell, 3), shade(c, heatAlpha(n, goal)))

          // today: a ring, so the current cell reads even before the first session
          if (key === todayKey) {
            s.append_stroke(roundRect(x + 0.5, y + 0.5, cell - 1, cell - 1, 2.5), stroke(1), shade(c, 0.6))
          }
        }
      }
    },
    {
      contentWidth: WIDTH,
      contentHeight: Math.round(HEAT_ROWS * heatCell(WIDTH) + (HEAT_ROWS - 1) * GAP),
      hexpand: true,
      vexpand: false,
    },
  )

  pomodoro.subscribe(() => self.queue_draw())

  self.set_has_tooltip(true)
  self.connect("query-tooltip", (_w, x, y, _kb, tip) => {
    const cell = heatCell(self.get_width())
    const pitch = cell + GAP
    const col = Math.floor(x / pitch)
    const row = Math.floor(y / pitch)
    if (col < 0 || col >= WEEKS || row < 0 || row >= HEAT_ROWS) return false
    if (x - col * pitch > cell || y - row * pitch > cell) return false

    const today = startOfToday()
    const d = cellDate(col, row, today)
    if (d.getTime() > today.getTime()) return false

    const n = pomodoro.days[dayKey(d)]?.sessions ?? 0
    const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric" })
    tip.set_text(`${date} · ${n} ${n === 1 ? "session" : "sessions"}`)
    return true
  })

  return self
}