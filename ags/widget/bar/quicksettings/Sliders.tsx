import GLib from "gi://GLib"
import { Gtk } from "ags/gtk4"
import { Accessor, createBinding, createState, onCleanup } from "ags"
import AstalWp from "gi://AstalWp?version=0.1"
import { open, run, setPage, readSys, listDir } from "./cc"
import Icon from "../../common/Icon"
import { volumeIcon } from "../../common/icons"

// icon · 0..1 scale · value 0..100 · optional chevron (opens a panel)
function SliderRow({ tone, icon, value, onChange, onChevron }: {
  tone: "blue" | "amber"
  icon: string | Accessor<string>
  value: Accessor<number>
  onChange: (v: number) => void
  onChevron?: () => void
}) {
  return (
    <box class={`cc-slider tone-${tone}`} spacing={10}>
      <Icon name={icon} fill class="cc-slider-icon" />
      <Gtk.Scale
        class="bloom-slider"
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
      <label class="cc-slider-val" xalign={1} label={value.as((v) => `${Math.round(v * 100)}`)} />
      {onChevron ? (
        <button class="cc-slider-chev bloom-round" valign={Gtk.Align.CENTER} onClicked={onChevron}>
          <Icon name="chevron_right" />
        </button>
      ) : (
        <box class="cc-slider-chev" />
      )}
    </box>
  )
}

function Volume() {
  const speaker = AstalWp.get_default()!.audio.defaultSpeaker
  return (
    <SliderRow
      tone="blue"
      icon={volumeIcon(speaker)}
      value={createBinding(speaker, "volume")}
      onChange={(v) => {
        speaker.volume = v
        if (speaker.mute && v > 0) speaker.mute = false
      }}
      onChevron={() => setPage("audio")}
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
        tone="amber"
        icon="light_mode"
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
    <box class="cc-sliders" orientation={Gtk.Orientation.VERTICAL}>
      <Volume />
      <Brightness />
    </box>
  )
}
