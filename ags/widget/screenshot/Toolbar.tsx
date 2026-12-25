import { createComputed, createState, type Accessor } from "ags"
import { Gtk } from "ags/gtk4"
import { timeout } from "ags/time"
import { onClass } from "../common/modules"
import { closeShot, screenshotGeometry, shotTarget } from "./Screenshot"
import { type Mode, nextTimer, timerLabel, nextFps, fpsLabel } from "./model"
import { recording, fps, setFps, startRecording, stopRecording } from "../../service/recorder"

type Kind = "photo" | "video"

const MODES: { id: Mode; icon: string; label: string }[] = [
  { id: "region", icon: "screenshot_region", label: "Region" },
  { id: "window", icon: "select_window", label: "Window" },
  { id: "screen", icon: "desktop_windows", label: "Screen" },
]
const KINDS: { id: Kind; icon: string; label: string }[] = [
  { id: "photo", icon: "photo_camera", label: "Photo" },
  { id: "video", icon: "videocam", label: "Video" },
]

// read by the session overlay (Screenshot.tsx), which redraws when it changes
export const [mode, setMode] = createState<Mode>("region")
const [kind, setKind] = createState<Kind>("photo")
const [mic, setMic] = createState(false)
const [delay, setDelay] = createState(0)

const wait = (s: number) => new Promise<void>((r) => (s ? timeout(s * 1000, () => r()) : r()))

// hide the session, then the delay, then grim / wf-recorder on the session's selection
export async function capture() {
  if (recording.get()) {
    closeShot()
    return stopRecording()
  }
  const geometry = shotTarget()
  closeShot()
  if (geometry === null) return
  await wait(delay.get())
  if (kind.get() === "photo") screenshotGeometry(geometry)
  else startRecording({ geometry, audio: mic.get() })
}

const Divider = () => <box class="shot-vr" />

// a button of the bar: a sign and its name or value. White while `on`
function Key({ icon, text, tip, on, sensitive = true, class: cls = "", onClick }: {
  icon: string | Accessor<string>
  text: string | Accessor<string>
  tip?: string
  on?: Accessor<boolean>
  sensitive?: boolean | Accessor<boolean>
  class?: string
  onClick: () => void
}) {
  return (
    <button
      class={`shot-key ${cls}`.trim()}
      $={onClass(on)}
      sensitive={sensitive}
      tooltipText={tip ?? ""}
      onClicked={onClick}
    >
      <box spacing={7} halign={Gtk.Align.CENTER}>
        <label class="mb-i" label={icon} />
        <label class="shot-text" xalign={0} label={text} />
      </box>
    </button>
  )
}

// screenshot / record toolbar (the session's ShotMenu.tsx), one of the menu bar's cards laid on its side:
// mode · photo / video · mic, fps, delay · Capture
export default function Toolbar() {
  const video = kind.as((k) => k === "video")
  return (
    <box class="mb-menu shot-bar" spacing={2}>
      {MODES.map((m) => (
        <Key icon={m.icon} text={m.label} on={mode.as((v) => v === m.id)} onClick={() => setMode(m.id)} />
      ))}
      <Divider />
      {KINDS.map((k) => (
        <Key icon={k.icon} text={k.label} on={kind.as((v) => v === k.id)} onClick={() => setKind(k.id)} />
      ))}
      <Divider />
      <Key
        class="value"
        icon={mic.as((m) => (m ? "mic" : "mic_off"))}
        text={mic.as((m) => (m ? "On" : "Off"))}
        tip="Record Audio"
        on={createComputed(() => mic() && video())}
        sensitive={video}
        onClick={() => setMic(!mic.get())}
      />
      <Key
        class="value"
        icon="speed"
        text={fps.as(fpsLabel)}
        tip="Frame Rate"
        sensitive={video}
        onClick={() => setFps(nextFps(fps.get()))}
      />
      <Key
        class="value"
        icon={delay.as((d) => (d ? "timer" : "timer_off"))}
        text={delay.as(timerLabel)}
        tip="Delay"
        on={delay.as((d) => d > 0)}
        onClick={() => setDelay(nextTimer(delay.get()))}
      />
      <Divider />
      <button class="shot-key shot-go on" onClicked={() => capture()}>
        <label label={createComputed(() => (recording() ? "Stop" : video() ? "Record" : "Capture"))} />
      </button>
    </box>
  )
}
