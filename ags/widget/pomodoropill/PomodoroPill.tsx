import { createState } from "ags"
import { Gtk } from "ags/gtk4"
import { Motion } from "../common/motion"
import { bloomEnter, setTone } from "../common/bloom"
import Gsk from "gi://Gsk"
import { arcPath, canvas, shade, stroke, type Paint } from "../desktop/widgets/draw"
import { pomodoro, type PomodoroState, type Settings } from "../../service/pomodoro"
import { Heatmap, Streak } from "./PomodoroStats"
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

const PHASE_TONE = { focus: "coral", short: "green", long: "blue" } as const

const ring =
  (lineWidth: number): Paint =>
    (s, w, h, c): void => {
      const frac = pomodoro.fraction
      const r = Math.min(w, h) / 2 - lineWidth
      const cx = w / 2
      const cy = h / 2
      const start = -Math.PI / 2

      s.append_stroke(arcPath(cx, cy, r, 0, 2 * Math.PI), stroke(lineWidth), shade(c, 0.2))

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

function Stepper({
  label,
  field,
  min,
  max,
}: {
  label: string
  field: keyof Settings
  min: number
  max: number
}) {
  const value = state.as(() => pomodoro.settings[field])
  const step = (d: number) => {
    const next = Math.min(max, Math.max(min, pomodoro.settings[field] + d))
    pomodoro.setSettings({ [field]: next } as Partial<Settings>)
  }
  return (
    <box class="pomo-step" hexpand spacing={4}>
      <label class="pomo-step-label" label={label} xalign={0} hexpand />
      <button class="bloom-round pomo-step-btn" valign={Gtk.Align.CENTER} onClicked={() => step(-1)}>
        <Icon name="remove" />
      </button>
      <label class="pomo-step-val" label={value.as((v) => String(v))} />
      <button class="bloom-round pomo-step-btn" valign={Gtk.Align.CENTER} onClicked={() => step(1)}>
        <Icon name="add" />
      </button>
    </box>
  )
}

export default function PomodoroPill() {
  let motion: Motion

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
        $={(self) => bloomEnter(self, motion, "top-right")}
      >
        <Motion origin="top" $={(self) => (motion = self)}>
          <box
            class="bloom pomo-card"
            widthRequest={332}
            // only the phase class and tone toggle, so the static classes stay
            $={(self: Gtk.Box) => {
              const phase = () => {
                for (const k of ["focus", "short", "long"]) self.remove_css_class(k)
                self.add_css_class(state.get().phase)
                setTone(self, PHASE_TONE[state.get().phase])
              }
              phase()
              state.subscribe(phase)
            }}
            orientation={Gtk.Orientation.VERTICAL}
            spacing={12}
          >
            <box class="bloom-bare">
              <label
                class="pomo-phase bloom-title"
                xalign={0}
                hexpand
                label={state.as((s) => PHASE_NAME[s.phase])}
              />
              <label
                class="pomo-session bloom-sub"
                label={state.as(
                  (s) =>
                    `Session ${sessionOf(s.phase, s.cycle, pomodoro.settings.longEvery)} of ${pomodoro.settings.longEvery}`,
                )}
              />
            </box>

            <overlay halign={Gtk.Align.CENTER}>
              <Ring size={150} line={7} />
              <label
                $type="overlay"
                class="pomo-big"
                halign={Gtk.Align.CENTER}
                valign={Gtk.Align.CENTER}
                label={state.as((s) => fmt(s.remaining))}
              />
            </overlay>

            <box class="pomo-controls" halign={Gtk.Align.CENTER} spacing={10}>
              <button
                class="bloom-round pomo-ctl"
                valign={Gtk.Align.CENTER}
                tooltipText="Reset"
                onClicked={() => pomodoro.reset()}>
                <Icon name="replay" />
              </button>
              <button class="bloom-cta pomo-ctl main" onClicked={() => pomodoro.toggle()}>
                <Icon name={state.as((s) => (s.running ? "pause" : "play_arrow"))} fill />
              </button>
              <button
                class="bloom-round pomo-ctl"
                valign={Gtk.Align.CENTER}
                tooltipText="Skip"
                onClicked={() => pomodoro.skip()}>
                <Icon name="skip_next" fill />
              </button>
            </box>

            <Gtk.Entry
              class="pomo-task"
              placeholderText="What are you focusing on?"
              $={(self: Gtk.Entry) => {
                self.set_text(pomodoro.state.task)
                self.connect("changed", () => pomodoro.setTask(self.get_text()))
              }}
            />

            <box class="bloom-card" orientation={Gtk.Orientation.VERTICAL} spacing={6}>
              <box>
                <label
                  class="pomo-goal-label"
                  xalign={0}
                  hexpand
                  label={state.as(
                    () => `Today · ${pomodoro.today.sessions} / ${pomodoro.settings.goal} sessions`,
                  )}
                />
                <Streak />
              </box>
              <Gtk.ProgressBar
                class="bloom-bar pomo-goal"
                fraction={state.as(() =>
                  Math.min(1, pomodoro.today.sessions / Math.max(1, pomodoro.settings.goal)),
                )}
              />
              <Heatmap />
            </box>

            <box class="bloom-card" orientation={Gtk.Orientation.VERTICAL} spacing={8}>
              <box spacing={12} homogeneous>
                <Stepper label="Focus" field="focus" min={1} max={120} />
                <Stepper label="Short" field="short" min={1} max={60} />
              </box>
              <box spacing={12} homogeneous>
                <Stepper label="Long" field="long" min={1} max={60} />
                <Stepper label="Goal" field="goal" min={1} max={24} />
              </box>
            </box>
          </box>
        </Motion>
      </popover>
    </menubutton>
  )
}