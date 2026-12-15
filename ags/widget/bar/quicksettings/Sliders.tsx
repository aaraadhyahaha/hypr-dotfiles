import GLib from "gi://GLib"
import { Gtk } from "ags/gtk4"
import { Accessor, createBinding, createState, onCleanup } from "ags"
import AstalWp from "gi://AstalWp?version=0.1"
import { open, run, setPage, readSys, listDir, GAP } from "./cc"
import Icon from "../../common/Icon"
import { volumeIcon } from "../../common/icons"

// a module: title over small icon · 0..1 scale · large icon, with an optional round button
function SliderRow({ title, low, high, value, onChange, onMore }: {
  title: string
  low: string | Accessor<string>
  high: string
  value: Accessor<number>
  onChange: (v: number) => void
  onMore?: () => void
}) {
  return (
    <box class="cc-mod cc-slider" orientation={Gtk.Orientation.VERTICAL}>
      <label class="cc-title" xalign={0} label={title} />
      <box spacing={8}>
        <Icon name={low} fill class="cc-slider-low" />
        <Gtk.Scale
          class="cc-scale"
          hexpand
          drawValue={false}
          $={(self) => {
            self.set_range(0, 1)
            self.set_value(value.get())
            onCleanup(
              value.subscribe(() => {
                if (Math.abs(self.get_value() - value.get()) > 0.005) self.set_value(value.get())
              }),
            )
            // change-value fires only for user input, so syncing from the source never writes back
            self.connect("change-value", (_, _scroll, v) => {
              onChange(Math.max(0, Math.min(1, v)))
              return false
            })
          }}
        />
        <Icon name={high} fill class="cc-slider-high" />
        {onMore && (
          <button class="cc-slider-more glass-solid" valign={Gtk.Align.CENTER} tooltipText="Sound Settings" onClicked={onMore}>
            <Icon name="speaker" fill />
          </button>
        )}
      </box>
    </box>
  )
}

function Volume() {
  const speaker = AstalWp.get_default()!.audio.defaultSpeaker
  return (
    <SliderRow
      title="Sound"
      low={volumeIcon(speaker)}
      high="volume_up"
      value={createBinding(speaker, "volume")}
      onChange={(v) => {
        speaker.volume = v
        if (speaker.mute && v > 0) speaker.mute = false
      }}
      onMore={() => setPage("audio")}
    />
  )
}

// backlight level 0..100, or null without a backlight (or brightnessctl, which sets it).
// Read from sysfs, as brightnessctl does, so the CC can read it as it opens without spawning.
const hasBrightnessctl = GLib.find_program_in_path("brightnessctl") !== null
export const readBrightness = async (): Promise<number | null> => {
  const dev = listDir("/sys/class/backlight")[0]
  if (!hasBrightnessctl || !dev) return null
  const cur = Number(readSys(`/sys/class/backlight/${dev}/brightness`))
  const max = Number(readSys(`/sys/class/backlight/${dev}/max_brightness`))
  return max > 0 && Number.isFinite(cur) ? Math.round((cur * 100) / max) : null
}

// never 0: a black screen can't be turned back up by eye
export const setBrightness = (pct: number) =>
  run(["brightnessctl", "-c", "backlight", "set", `${Math.max(1, Math.min(100, Math.round(pct)))}%`])

// brightnessctl has no change events: read on open; hidden when there's no backlight
function Brightness() {
  const [level, setLevel] = createState(0)
  const [present, setPresent] = createState(false)
  const read = () =>
    readBrightness().then((n) => {
      setPresent(n !== null)
      if (n !== null) setLevel(n / 100)
    })
  read()
  onCleanup(open.subscribe(() => open.get() && read()))

  return (
    <box visible={present}>
      <SliderRow
        title="Display"
        low="light_mode"
        high="light_mode"
        value={level}
        onChange={(v) => {
          setLevel(v)
          setBrightness(v * 100)
        }}
      />
    </box>
  )
}

export default function Sliders() {
  return (
    <box orientation={Gtk.Orientation.VERTICAL} spacing={GAP}>
      <Brightness />
      <Volume />
    </box>
  )
}
