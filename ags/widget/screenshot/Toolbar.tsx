import { createComputed, createState } from "ags"
import { timeout } from "ags/time"
import Icon from "../common/Icon"
import { ModuleGlass, Round, Segments, moduleClass, onClass } from "../common/modules"
import { CELL, GAP } from "../bar/quicksettings/cc"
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

// screenshot / record toolbar (the session's ShotMenu.tsx), a row of glass modules:
// mode · photo / video · mic · fps · delay · Capture
export default function Toolbar() {
  const video = kind.as((k) => k === "video")
  const [on] = createState(true) // the one primary action: always the white button
  return (
    <box class={moduleClass("shot-bar")}>
      <ModuleGlass mode="regular">
        <box spacing={GAP}>
          <Segments items={MODES} value={mode} width={3} onPick={setMode} />
          <Segments items={KINDS} value={kind} width={2} onPick={setKind} />
          <Round
            icon={mic.as((m) => (m ? "mic" : "mic_off"))}
            label="Record Audio"
            value={mic.as((m) => (m ? "On" : "Off"))}
            on={createComputed(() => mic() && video())}
            sensitive={video}
            onClick={() => setMic(!mic.get())}
          />
          <Round
            icon="speed"
            label="Frame Rate"
            value={fps.as(fpsLabel)}
            sensitive={video}
            onClick={() => setFps(nextFps(fps.get()))}
          />
          <Round
            icon={delay.as((d) => (d ? "timer" : "timer_off"))}
            label="Delay"
            value={delay.as(timerLabel)}
            on={delay.as((d) => d > 0)}
            onClick={() => setDelay(nextTimer(delay.get()))}
          />
          <button
            class="cc-mod cc-round shot-go"
            widthRequest={CELL}
            heightRequest={CELL}
            tooltipText={createComputed(() => (recording() ? "Stop" : video() ? "Record" : "Capture"))}
            onClicked={() => capture()}
            $={onClass(on)}
          >
            <Icon
              name={createComputed(() => (recording() ? "stop_circle" : video() ? "radio_button_checked" : "photo_camera"))}
              fill
            />
          </button>
        </box>
      </ModuleGlass>
    </box>
  )
}
