import { Accessor } from "ags"
import { pomodoro, type Settings } from "../../../service/pomodoro"
import type { Page, Row } from "../types"

// the timer emits every second; setSettings replaces the object, so this passes on only real changes
const settings = new Accessor<Settings>(
  () => pomodoro.settings,
  (changed) => {
    let last = pomodoro.settings
    return pomodoro.subscribe(() => {
      if (pomodoro.settings === last) return
      last = pomodoro.settings
      changed()
    })
  },
)

const stepper = (key: keyof Settings, label: string, max: number, text: (v: number) => string): Row => ({
  kind: "stepper",
  label,
  value: settings.as((s) => s[key]),
  set: (v) => pomodoro.setSettings({ [key]: v }),
  min: 1,
  max,
  step: 1,
  text,
})

const minutes = (v: number) => `${v} min`

export const focus: Page = {
  id: "focus",
  title: "Focus timer",
  icon: "schedule",
  groups: [
    [
      stepper("focus", "Focus", 120, minutes),
      stepper("short", "Short break", 60, minutes),
      stepper("long", "Long break", 60, minutes),
    ],
    [stepper("goal", "Daily goal", 24, (v) => (v === 1 ? "1 session" : `${v} sessions`))],
  ],
}
