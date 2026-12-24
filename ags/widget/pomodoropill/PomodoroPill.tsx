import { createState } from "ags"
import { Gtk } from "ags/gtk4"
import { ModulePopover, Ring, Round, cells, onClass } from "../common/modules"
import { CELL, GAP } from "../bar/quicksettings/cc"
import { fmtClock } from "../../service/timerModel"
import { pomodoro, type PomodoroState, type Settings } from "../../service/pomodoro"
import { GoalBar, Heatmap, Streak } from "./PomodoroStats"
import Icon from "../common/Icon"
import { openSettings } from "../settings/open"
import { contextMenu } from "../bar/common/barMenu"
import { Hairline, PanelRow } from "../bar/status/panelParts"
import { sessionOf } from "./model"

const [state, setState] = createState<PomodoroState>({ ...pomodoro.state })
pomodoro.subscribe(() => setState({ ...pomodoro.state }))

const fmt = (sec: number): string => {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
}

const PHASE_NAME = { focus: "Focus", short: "Short break", long: "Long break" } as const

// the history card's other face: timer lengths and the goal
const [editing, setEditing] = createState(false)

const frac = () => pomodoro.fraction

// a settings row: name · − value +
function Stepper({ label, field, max, unit = "" }: {
  label: string
  field: keyof Settings
  max: number
  unit?: string
}) {
  const step = (d: number) => {
    const next = Math.min(max, Math.max(1, pomodoro.settings[field] + d))
    pomodoro.setSettings({ [field]: next } as Partial<Settings>)
  }
  return (
    <box spacing={8} vexpand>
      <label class="cc-title" label={label} xalign={0} hexpand />
      <button class="cc-fill glass-solid" valign={Gtk.Align.CENTER} tooltipText="Less" onClicked={() => step(-1)}>
        <Icon name="remove" />
      </button>
      <label class="pomo-step-val" label={state.as(() => `${pomodoro.settings[field]}${unit}`)} />
      <button class="cc-fill glass-solid" valign={Gtk.Align.CENTER} tooltipText="More" onClicked={() => step(1)}>
        <Icon name="add" />
      </button>
    </box>
  )
}

// "Session 2 of 4 · ends 14:32"
const status = (s: PomodoroState): string => {
  const every = pomodoro.settings.longEvery
  // whole seconds: the tick's few ms of jitter must not flip the minute back and forth
  const end = Math.round(Date.now() / 1000 + s.remaining) * 1000
  const when = s.running ? `ends ${fmtClock(end)}` : s.remaining === s.total ? "ready" : "paused"
  return `Session ${sessionOf(s.phase, s.cycle, every)} of ${every} · ${when}`
}

function TimerCard() {
  const [on] = createState(true) // the one primary action: always the white button
  return (
    <box class="cc-mod cc-card pomo-timer" heightRequest={cells(2)}>
      <box orientation={Gtk.Orientation.VERTICAL} hexpand>
        <label class="cc-title" xalign={0} label={state.as((s) => PHASE_NAME[s.phase])} />
        <label class="cc-big" xalign={0} label={state.as((s) => fmt(s.remaining))} />
        <label class="cc-sub" xalign={0} label={state.as(status)} />
        <box spacing={8} vexpand valign={Gtk.Align.END}>
          <button class="cc-fill glass-solid cc-ctl" tooltipText="Reset" onClicked={() => pomodoro.reset()}>
            <Icon name="replay" />
          </button>
          <button class="cc-fill glass-solid cc-ctl" tooltipText="Skip" onClicked={() => pomodoro.skip()}>
            <Icon name="skip_next" fill />
          </button>
        </box>
      </box>
      <overlay valign={Gtk.Align.CENTER}>
        <Ring size={122} line={7} frac={frac} on={state} />
        <button
          $type="overlay"
          class="cc-play"
          $={onClass(on)}
          widthRequest={CELL}
          heightRequest={CELL}
          halign={Gtk.Align.CENTER}
          valign={Gtk.Align.CENTER}
          tooltipText={state.as((s) => (s.running ? "Pause" : "Start"))}
          onClicked={() => pomodoro.toggle()}
        >
          <Icon name={state.as((s) => (s.running ? "pause" : "play_arrow"))} fill />
        </button>
      </overlay>
    </box>
  )
}

const TaskEntry = ({ onReady }: { onReady?: (entry: Gtk.Entry) => void }) => (
  <Gtk.Entry
    hexpand
    placeholderText="What are you focusing on?"
    $={(self: Gtk.Entry) => {
      onReady?.(self)
      // the launcher sets the task too
      const sync = () => self.text !== pomodoro.state.task && self.set_text(pomodoro.state.task)
      sync()
      self.connect("changed", () => {
        if (self.text !== pomodoro.state.task) pomodoro.setTask(self.text)
      })
      state.subscribe(sync)
    }}
  />
)

function Task() {
  let entry: Gtk.Entry
  return (
    <box class="cc-mod cc-capsule pomo-task" widthRequest={cells(3)} heightRequest={CELL} spacing={10}>
      {/* the whole capsule is the field */}
      <Gtk.GestureClick onPressed={() => entry.grab_focus()} />
      <box valign={Gtk.Align.CENTER}>
        <Icon name="edit" fill class="cc-fill cc-disc" />
      </box>
      <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} hexpand>
        <label class="cc-title" xalign={0} label="Task" />
        <TaskEntry onReady={(self) => (entry = self)} />
      </box>
    </box>
  )
}

// history, or the settings in its place: a homogeneous stack, so the popover never resizes
function TodayCard() {
  return (
    <box class="cc-mod cc-card pomo-today">
      <Gtk.Stack visibleChildName={editing.as((e) => (e ? "settings" : "today"))} transitionType={Gtk.StackTransitionType.NONE}>
        <box $type="named" name="today" orientation={Gtk.Orientation.VERTICAL}>
          <box spacing={8}>
            <label class="cc-title" label="Today" />
            <label
              class="cc-sub"
              xalign={0}
              hexpand
              label={state.as(() => `${pomodoro.today.sessions} of ${pomodoro.settings.goal} sessions`)}
            />
            <Streak />
          </box>
          <GoalBar />
          <Heatmap />
        </box>
        <box $type="named" name="settings" orientation={Gtk.Orientation.VERTICAL}>
          <Stepper label="Focus" field="focus" max={120} unit=" min" />
          <Stepper label="Short break" field="short" max={60} unit=" min" />
          <Stepper label="Long break" field="long" max={60} unit=" min" />
          <Stepper label="Daily goal" field="goal" max={24} />
        </box>
      </Gtk.Stack>
    </box>
  )
}

export const POMODORO_MENU = { class: "pomo-panel", height: 440, onVisible: (v: boolean) => !v && setEditing(false) }

// for the popover below or a panel of the menu bar (bar/status/corner.ts)
export const pomodoroModules = () => [
  <TimerCard />,
  <box spacing={GAP}>
    <Task />
    <Round icon="settings" label="Timer Settings" on={editing} onClick={() => setEditing(!editing.get())} />
  </box>,
  <TodayCard />,
]

// the same on the menu bar's own card, laid out like its menus
export const pomodoroFlat = (close: () => void) => [
  <TimerCard />,
  <Hairline />,
  <box class="mb-field">
    <label class="mb-i mb-lead" label="edit" />
    <TaskEntry />
  </box>,
  <Hairline />,
  <TodayCard />,
  <Hairline />,
  <PanelRow icon="tune" text="Edit Timer" on={editing} onClick={() => setEditing(!editing.get())} />,
  <PanelRow icon="settings" text="Focus Settings…" onClick={() => (close(), openSettings("focus"))} />,
]

export const pomodoroTime = state.as((s) => fmt(s.remaining))
export const pomodoroTip = state.as((s) => `${PHASE_NAME[s.phase]}${s.task ? " · " + s.task : ""}`)
// started and not reset: a paused session counts
export const pomodoroActive = state.as((s) => s.running || s.remaining !== s.total)

export default function PomodoroPill() {
  return (
    <menubutton
      class={state.as(
        (s) =>
          `pomo ${s.phase} ${s.running ? "running" : "paused"} ${!s.running && s.remaining === s.total ? "idle" : ""
          }`,
      )}
      tooltipText={pomodoroTip}
      $={contextMenu(() => {
        const running = state.get().running
        return [
          { icon: running ? "pause" : "play_arrow", text: running ? "Pause" : "Start", act: () => pomodoro.toggle() },
          { icon: "skip_next", text: "Skip", act: () => pomodoro.skip() },
          { icon: "replay", text: "Reset", act: () => pomodoro.reset() },
          { icon: "settings", text: "Timer Settings", act: () => openSettings("focus") },
        ]
      })}
    >
      <box spacing={6}>
        <Ring size={16} line={2.5} frac={frac} on={state} />
        <label class="pomo-time" label={pomodoroTime} />
      </box>

      <ModulePopover {...POMODORO_MENU}>
        {pomodoroModules()}
      </ModulePopover>
    </menubutton>
  )
}
