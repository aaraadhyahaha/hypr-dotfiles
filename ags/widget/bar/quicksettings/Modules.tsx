import GLib from "gi://GLib"
import { Gtk } from "ags/gtk4"
import { Accessor, createBinding, createComputed, createState, onCleanup } from "ags"
import { timeout } from "ags/time"
import Pango from "gi://Pango"
import AstalWp from "gi://AstalWp?version=0.1"
import AstalNotifd from "gi://AstalNotifd?version=0.1"
import AstalNetwork from "gi://AstalNetwork?version=0.1"
import AstalBluetooth from "gi://AstalBluetooth?version=0.1"
import {
  open, afterOpen, closeCC, setPage, run,
  NIGHT_K, nightOn, checkNight, toggleNight,
  planeOn, checkPlane, setPlane,
  grayOn, checkGray, toggleGray,
  CELL, GAP,
} from "./cc"
import { themeMode, setTheme } from "./theme"
import { recording, elapsed, toggleRecording, fmtElapsed } from "../../../service/recorder"
import { screenshotRegion } from "../../screenshot/Screenshot"
import { openPowerMenu } from "../modules/Power"
import { LAYER_GONE } from "../../common/motion"
import { wifiIcon, btIcon } from "../../common/icons"
import Icon from "../../common/Icon"

// `$` of a widget that wears `on` while its state is on. The glass adds its own classes (ink-*,
// hl-ink-*) to shapes and buttons, and a reactive `class` would replace them all.
export const onClass = (on?: Accessor<boolean>) => (self: Gtk.Widget) => {
  if (!on) return
  const sync = () =>
    on.get() ? self.add_css_class("on") : self.remove_css_class("on")
  sync()
  onCleanup(on.subscribe(sync))
}

// a two-cell capsule: the round well toggles; the text beside it opens the panel, or toggles too
function Capsule({ icon, title, sub, on, onToggle, onOpen }: {
  icon: string | Accessor<string>
  title: string
  sub?: Accessor<string>
  on: Accessor<boolean>
  onToggle: () => void
  onOpen?: () => void
}) {
  return (
    <box class="cc-mod cc-capsule" widthRequest={CELL * 2 + GAP} heightRequest={CELL} $={onClass(on)}>
      <button class="cc-well" valign={Gtk.Align.CENTER} tooltipText={title} onClicked={onToggle} $={onClass(on)}>
        <Icon name={icon} fill />
      </button>
      <button class="cc-capsule-text" hexpand onClicked={() => (onOpen ?? onToggle)()}>
        <box>
          <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} hexpand>
            <label class="cc-title" xalign={0} wrap={!sub} lines={2} maxWidthChars={9} label={title} />
            {sub && (
              <label
                class="cc-sub"
                xalign={0}
                maxWidthChars={10}
                ellipsize={Pango.EllipsizeMode.END}
                label={sub}
              />
            )}
          </box>
          {onOpen && <Icon name="chevron_right" class="cc-chevron" />}
        </box>
      </button>
    </box>
  )
}

// a one-cell round control: a toggle when it has `on`, otherwise an action
function Round({ icon, label, on, sensitive = true, onClick }: {
  icon: string | Accessor<string>
  label: string | Accessor<string>
  on?: Accessor<boolean>
  sensitive?: boolean
  onClick: () => void
}) {
  return (
    <button
      class="cc-mod cc-round"
      $={onClass(on)}
      widthRequest={CELL}
      heightRequest={CELL}
      sensitive={sensitive}
      tooltipText={label}
      onClicked={onClick}
    >
      <Icon name={icon} fill />
    </button>
  )
}

export function Wifi() {
  const wifi = AstalNetwork.get_default().wifi
  if (!wifi) {
    const [off] = createState(false)
    const [sub] = createState("Unavailable")
    return <Capsule icon="wifi_off" title="Wi-Fi" sub={sub} on={off} onToggle={() => {}} />
  }
  const enabled = createBinding(wifi, "enabled")
  const ssid = createBinding(wifi, "ssid")
  return (
    <Capsule
      icon={wifiIcon(wifi)}
      title="Wi-Fi"
      sub={createComputed(() => (!enabled() ? "Off" : ssid() || "Not connected"))}
      on={enabled}
      onToggle={() => (wifi.enabled = !wifi.enabled)}
      onOpen={() => setPage("wifi")}
    />
  )
}

export function Bluetooth() {
  const bt = AstalBluetooth.get_default()
  const powered = createBinding(bt, "isPowered")
  const connected = createBinding(bt, "isConnected")
  const devices = createBinding(bt, "devices")
  const sub = createComputed(() => {
    if (!powered()) return "Off"
    if (!connected()) return "On"
    const d = devices().find((d) => d.connected)
    return d?.alias || d?.name || "Connected"
  })
  return (
    <Capsule
      icon={btIcon(bt)}
      title="Bluetooth"
      sub={sub}
      on={powered}
      onToggle={() => bt.toggle()}
      onOpen={() => setPage("bt")}
    />
  )
}

export function Dnd() {
  const notifd = AstalNotifd.get_default()
  const dnd = createBinding(notifd, "dontDisturb")
  return (
    <Capsule
      icon="do_not_disturb_on"
      title="Do Not Disturb"
      sub={dnd.as((d) => (d ? "On" : "Off"))}
      on={dnd}
      onToggle={() => (notifd.dontDisturb = !notifd.dontDisturb)}
    />
  )
}

export function NightLight() {
  // re-checked after the open motion: it's a pgrep
  onCleanup(afterOpen(checkNight))
  return (
    <Round
      icon="nightlight"
      label={nightOn.as((o) => (o ? `Night Light: ${NIGHT_K} K` : "Night Light"))}
      on={nightOn}
      onClick={toggleNight}
    />
  )
}

export function DarkMode() {
  // anything but "light" counts as dark, as theme-apply.sh does
  const dark = themeMode.as((m) => m !== "light")
  return (
    <Round
      icon="contrast"
      label="Dark Mode"
      on={dark}
      onClick={() => setTheme(themeMode.get() === "light" ? "dark" : "light")}
    />
  )
}

// hide the Control Center, then act once its surface is gone (it would show in the capture)
const afterClose = (fn: () => void) => {
  closeCC()
  timeout(LAYER_GONE, fn)
}

// close, then act
const act = (fn: () => void) => () => {
  closeCC()
  fn()
}

export function Actions() {
  const mic = AstalWp.get_default()!.audio.defaultMicrophone
  const micMuted = createBinding(mic, "mute")
  const canRecord = GLib.find_program_in_path("wf-recorder") !== null

  // airplane from sysfs at once; grayscale is re-read since a Hyprland reload clears the shader
  onCleanup(
    open.subscribe(() => {
      if (!open.get()) return
      checkPlane()
      checkGray()
    }),
  )

  return (
    <box orientation={Gtk.Orientation.VERTICAL} spacing={GAP}>
      <box spacing={GAP}>
        <Round icon="flight" label="Airplane Mode" on={planeOn} onClick={() => setPlane(!planeOn.get())} />
        <Round icon={micMuted.as((m) => (m ? "mic_off" : "mic"))} label="Mute Microphone" on={micMuted} onClick={() => (mic.mute = !mic.mute)} />
        <Round icon="screenshot_region" label="Screenshot Region" onClick={() => afterClose(screenshotRegion)} />
        <Round
          icon="radio_button_checked"
          label={createComputed(() =>
            recording() ? `Stop Recording (${fmtElapsed(elapsed())})` : canRecord ? "Record Screen" : "Record Screen: wf-recorder missing",
          )}
          sensitive={canRecord}
          on={recording}
          onClick={() => (recording.get() ? toggleRecording() : afterClose(toggleRecording))}
        />
      </box>
      <box spacing={GAP}>
        <Round icon="filter_b_and_w" label="Grayscale" on={grayOn} onClick={toggleGray} />
        <Round icon="settings" label="Settings" onClick={act(() => run(["nwg-look"]))} />
        <Round icon="lock" label="Lock" onClick={act(() => run(["loginctl", "lock-session"]))} />
        <Round icon="power_settings_new" label="Power" onClick={act(openPowerMenu)} />
      </box>
    </box>
  )
}
