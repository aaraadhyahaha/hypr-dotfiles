import { createState } from "ags"
import { Gtk } from "ags/gtk4"
import { Motion } from "../common/motion"
import { bloomEnter, bloomFrame } from "../common/bloom"
import GlassSurface from "../common/GlassSurface"
import { enterWhenInked, warmGlass, FLOOR, LARGE_FLOOR, MODULE_PARAMS } from "../common/glassPopover"
import { glassAvailable } from "../bar/glass/lib"
import type { GlassMode } from "../bar/glass/glass"
import { CARD_RADIUS, CELL, GAP, glassModeUnder } from "../bar/quicksettings/cc"
import { onClass } from "../bar/quicksettings/Modules"
import { fmtClock } from "../../service/timerModel"
import Gsk from "gi://Gsk"
import { arcPath, canvas, shade, stroke, type Paint } from "../desktop/widgets/draw"
import { pomodoro, type PomodoroState, type Settings } from "../../service/pomodoro"
import { GoalBar, Heatmap, Streak } from "./PomodoroStats"
import Icon from "../common/Icon"
import { sessionOf } from "./model"

const [state, setState] = createState<PomodoroState>({ ...pomodoro.state })
pomodoro.subscribe(() => setState({ ...pomodoro.state }))

const fmt = (sec: number): string => {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
}

const PHASE_NAME = { focus: "Focus", short: "Short break", long: "Long break" } as const

// CSS class → corner radius of each glass module; the grid is the Control Center's, four cells wide
const SHAPES = { "pomo-card": CARD_RADIUS, "pomo-task": 999, "cc-round": 999 }
const SHAPE_FLOOR = { "pomo-card": LARGE_FLOOR }
const WIDTH = CELL * 4 + GAP * 3

const [glassMode, setGlassMode] = createState<GlassMode>("regular")
// the history card's other face: timer lengths and the goal
const [editing, setEditing] = createState(false)

const ring =
  (lineWidth: number): Paint =>
    (s, w, h, c): void => {
      const frac = pomodoro.fraction
      const r = Math.min(w, h) / 2 - lineWidth
      const cx = w / 2
      const cy = h / 2
      const start = -Math.PI / 2

      s.append_stroke(arcPath(cx, cy, r, 0, 2 * Math.PI), stroke(lineWidth), shade(c, 0.18))

      if (frac > 0) {
        s.append_stroke(arcPath(cx, cy, r, start, start + 2 * Math.PI * frac), stroke(lineWidth, Gsk.LineCap.ROUND), shade(c, c.alpha))
      }
    }

// redrawn on each state change: the timer emits once a second, and at these sizes the arc moves
// well under a pixel per second, so per-frame redraws would look the same
function Ring({ size, line }: { size: number; line: number }) {
  const self = canvas("", ring(line), {
    contentWidth: size,
    contentHeight: size,
    hexpand: false,
    vexpand: false,
    halign: Gtk.Align.CENTER,
    valign: Gtk.Align.CENTER,
  })
  state.subscribe(() => self.queue_draw())
  return self
}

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
    <box class="cc-mod pomo-card pomo-timer" heightRequest={CELL * 2 + GAP}>
      <box orientation={Gtk.Orientation.VERTICAL} hexpand>
        <label class="cc-title" xalign={0} label={state.as((s) => PHASE_NAME[s.phase])} />
        <label class="pomo-big" xalign={0} label={state.as((s) => fmt(s.remaining))} />
        <label class="cc-sub" xalign={0} label={state.as(status)} />
        <box spacing={8} vexpand valign={Gtk.Align.END}>
          <button class="cc-fill glass-solid pomo-ctl" tooltipText="Reset" onClicked={() => pomodoro.reset()}>
            <Icon name="replay" />
          </button>
          <button class="cc-fill glass-solid pomo-ctl" tooltipText="Skip" onClicked={() => pomodoro.skip()}>
            <Icon name="skip_next" fill />
          </button>
        </box>
      </box>
      <overlay valign={Gtk.Align.CENTER}>
        <Ring size={122} line={7} />
        <button
          $type="overlay"
          class="pomo-play"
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

function Task() {
  let entry: Gtk.Entry
  return (
    <box class="cc-mod pomo-task" widthRequest={CELL * 3 + GAP * 2} heightRequest={CELL} spacing={10}>
      {/* the whole capsule is the field */}
      <Gtk.GestureClick onPressed={() => entry.grab_focus()} />
      <box valign={Gtk.Align.CENTER}>
        <Icon name="edit" fill class="cc-fill" />
      </box>
      <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} hexpand>
        <label class="cc-title" xalign={0} label="Task" />
        <Gtk.Entry
          hexpand
          placeholderText="What are you focusing on?"
          $={(self: Gtk.Entry) => {
            entry = self
            // the launcher sets the task too
            const sync = () => self.text !== pomodoro.state.task && self.set_text(pomodoro.state.task)
            sync()
            self.connect("changed", () => {
              if (self.text !== pomodoro.state.task) pomodoro.setTask(self.text)
            })
            state.subscribe(sync)
          }}
        />
      </box>
    </box>
  )
}

// history, or the settings in its place: a homogeneous stack, so the popover never resizes
function TodayCard() {
  return (
    <box class="cc-mod pomo-card pomo-today">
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

// where the popover will sit (centred on the pill, kept on screen), to ask what is under it
function column(pop: Gtk.Popover) {
  const pill = pop.get_parent()
  const root = pill?.get_root() as Gtk.Widget | null
  const [ok, at] = pill && root ? pill.compute_bounds(root) : [false, null]
  if (!ok || !at || !root) return undefined
  const centre = at.get_x() + at.get_width() / 2
  return { right: Math.max(0, root.get_width() - centre - WIDTH / 2), w: WIDTH, h: 440 }
}

export default function PomodoroPill() {
  let motion: Motion
  const glass = glassAvailable()

  return (
    <menubutton
      class={state.as(
        (s) =>
          `pomo ${s.phase} ${s.running ? "running" : "paused"} ${!s.running && s.remaining === s.total ? "idle" : ""
          }`,
      )}
      tooltipText={state.as((s) => `${PHASE_NAME[s.phase]}${s.task ? " · " + s.task : ""}`)}
      $={(self: Gtk.MenuButton) => {
        const g = new Gtk.GestureClick({ button: 3 })
        g.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
        g.connect("pressed", () => pomodoro.toggle())
        self.add_controller(g)
      }}
    >
      <box spacing={6}>
        <Ring size={16} line={2.5} />
        <label class="pomo-time" label={state.as((s) => fmt(s.remaining))} />
      </box>

      <popover
        class="bloom-pop"
        hasArrow={false}
        $={(self: Gtk.Popover) => {
          self.connect("notify::visible", () => !self.visible && setEditing(false))
          if (glass) {
            bloomFrame(self, motion)
            // runs before the first frame is drawn
            self.connect("show", () => setGlassMode(glassModeUnder(column(self))))
            enterWhenInked(self, motion)
            warmGlass(self)
          } else bloomEnter(self, motion, "top-right")
        }}
      >
        <Motion origin="top" $={(self) => (motion = self)}>
          <box
            class={glass ? "bloom large cc cc-live pomo-panel" : "bloom large cc pomo-panel"}
          >
            <GlassSurface
              mode={glassMode}
              shapes={SHAPES}
              shapeTint={SHAPE_FLOOR}
              radius={CARD_RADIUS}
              itemRadius={999}
              rim
              params={MODULE_PARAMS}
              tintSpec={FLOOR}
              snapIn
              class="cc-glass"
            >
              <box orientation={Gtk.Orientation.VERTICAL} spacing={GAP} widthRequest={WIDTH}>
                <TimerCard />
                <box spacing={GAP}>
                  <Task />
                  <button
                    class="cc-mod cc-round"
                    $={onClass(editing)}
                    widthRequest={CELL}
                    heightRequest={CELL}
                    tooltipText="Timer Settings"
                    onClicked={() => setEditing(!editing.get())}
                  >
                    <Icon name="settings" fill />
                  </button>
                </box>
                <TodayCard />
              </box>
            </GlassSurface>
          </box>
        </Motion>
      </popover>
    </menubutton>
  )
}
