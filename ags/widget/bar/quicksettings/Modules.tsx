import { Gtk } from "ags/gtk4"
import { Accessor, createBinding, createComputed, createState, onCleanup } from "ags"
import { timeout } from "ags/time"
import AstalWp from "gi://AstalWp?version=0.1"
import AstalNotifd from "gi://AstalNotifd?version=0.1"
import AstalNetwork from "gi://AstalNetwork?version=0.1"
import AstalBluetooth from "gi://AstalBluetooth?version=0.1"
import {
  afterOpen, closeCC, setPage, run,
  nightOn, checkNight, toggleNight,
} from "./cc"
import { prefs } from "../../../service/prefs"
import { awake, caffeineOn, setCaffeine } from "../../../service/caffeine"
import { openSettings } from "../../settings/open"
import { recording } from "../../../service/recorder"
import { openShot } from "../../screenshot/Screenshot"
import Icon from "../../common/Icon"
import { LAYER_GONE } from "../../common/motion"
import { wifiIcon, btIcon } from "../../common/icons"
import { Capsule, cells, Round } from "../../common/modules"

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
    <Round
      icon="do_not_disturb_on"
      label="Do Not Disturb"
      caption="No alerts"
      on={dnd}
      onClick={() => (notifd.dontDisturb = !notifd.dontDisturb)}
    />
  )
}

export function NightLight() {
  // re-checked after the open motion: it's a pgrep
  onCleanup(afterOpen(checkNight))
  return (
    <Round
      icon="nightlight"
      label={createComputed(() => (nightOn() ? `Night Light: ${prefs().nightK} K` : "Night Light"))}
      caption="Night"
      on={nightOn}
      onClick={toggleNight}
    />
  )
}

export function Awake() {
  onCleanup(afterOpen(caffeineOn))
  return <Round icon="coffee" label="Keep Screen Awake" caption="Awake" on={awake} onClick={() => setCaffeine(!awake.get())} />
}

export function MicMute() {
  const mic = AstalWp.get_default()!.audio.defaultMicrophone
  const muted = createBinding(mic, "mute")
  return (
    <Round
      icon={muted.as((m) => (m ? "mic_off" : "mic"))}
      label="Mute Microphone"
      caption="Mute mic"
      on={muted}
      onClick={() => (mic.mute = !mic.mute)}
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

function Door({ icon, label, onClick }: { icon: string | Accessor<string>; label: string | Accessor<string>; onClick: () => void }) {
  return (
    <button class="cc-door" hexpand onClicked={onClick}>
      <box spacing={7} halign={Gtk.Align.CENTER}>
        <Icon name={icon} fill />
        <label class="cc-title" label={label} />
      </box>
    </button>
  )
}

// the ways out of the Control Center, apart from its switches: one capsule of three
export function Doors() {
  return (
    <box class="cc-mod cc-capsule cc-doors" widthRequest={cells(4)} homogeneous>
      {/* the session's toolbar records too; while a recording runs, openShot() stops it */}
      <Door
        icon={recording.as((r) => (r ? "stop_circle" : "screenshot_region"))}
        label={recording.as((r) => (r ? "Stop" : "Capture"))}
        onClick={() => (recording.get() ? openShot() : afterClose(openShot))}
      />
      <Door icon="settings" label="Settings" onClick={act(() => openSettings())} />
      <Door icon="power_settings_new" label="Power" onClick={() => setPage("power")} />
    </box>
  )
}
