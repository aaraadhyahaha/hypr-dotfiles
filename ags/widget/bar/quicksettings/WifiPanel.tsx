import { Gtk } from "ags/gtk4"
import { Accessor, createBinding, createComputed, createState, For, onCleanup } from "ags"
import AstalNetwork from "gi://AstalNetwork?version=0.1"
import Icon from "../../common/Icon"
import { bloomRow, bloomSwitchRow } from "../../common/bloom"
import { checkPlane, closeCC, page, planeOn, setPlane } from "./cc"
import { Panel, Row, Check, Sep, List } from "./Panel"
import { MENUBAR } from "../menubar/config"
import { openSettings } from "../../settings/open"
import { type AP, connect, networks, saved, signal, subline } from "./wifi"

function Network({ ap, wifi, asking, setAsking }: {
  ap: AP
  wifi: AstalNetwork.Wifi
  asking: Accessor<string>
  setAsking: (ssid: string) => void
}) {
  const ssid = ap.ssid!
  const active = createBinding(wifi, "activeAccessPoint").as((a) => a?.ssid === ssid)
  const sub = active.as((on) => subline(ap, on))

  return (
    <box orientation={Gtk.Orientation.VERTICAL}>
      <Row
        icon={createBinding(ap, "strength").as(signal)}
        title={ssid}
        sub={sub}
        selected={active}
        end={
          <box spacing={8}>
            {ap.requiresPassword && <Icon name="lock" class="pnl-row-end-icon" />}
            <Check on={active} />
          </box>
        }
        onClick={() => {
          if (active.get()) wifi.deactivate_connection().catch(() => {})
          else if (ap.requiresPassword && !saved(ap)) setAsking(asking.get() === ssid ? "" : ssid)
          else connect(ap, null)
        }}
      />
      <revealer
        revealChild={asking.as((a) => a === ssid)}
        transitionType={MENUBAR.enabled ? Gtk.RevealerTransitionType.NONE : Gtk.RevealerTransitionType.SLIDE_DOWN}
      >
        <entry
          class="pnl-field"
          marginTop={4}
          visibility={false}
          placeholderText={`Password for ${ssid}`}
          onActivate={(self: Gtk.Entry) => {
            setAsking("")
            connect(ap, self.text)
            self.text = ""
          }}
        />
      </revealer>
    </box>
  )
}

export default function WifiPanel() {
  const wifi = AstalNetwork.get_default().wifi
  if (!wifi)
    return (
      <Panel tone="blue" title="Wi-Fi">
        <label class="bloom-bare bloom-muted" xalign={0} label="No Wi-Fi device" />
      </Panel>
    )

  const enabled = createBinding(wifi, "enabled")
  const aps = createBinding(wifi, "accessPoints")
  const active = createBinding(wifi, "activeAccessPoint")
  const list = createComputed(() => (enabled() ? networks(aps(), active()) : []))
  const [asking, setAsking] = createState("")
  const status = createComputed(() => {
    const ssid = active()?.ssid
    if (!enabled()) return "Off"
    return ssid ? `Connected to ${ssid}` : "Not connected"
  })

  // rescan each time the panel is shown
  onCleanup(
    page.subscribe(() => {
      setAsking("")
      if (page.get() === "wifi") checkPlane()
      if (page.get() === "wifi" && wifi.enabled) wifi.scan()
    }),
  )

  return (
    <Panel tone="blue" title="Wi-Fi" sub={status} on={enabled} onToggle={() => (wifi.enabled = !wifi.enabled)}>
      <List>
        <For each={list} id={(ap) => ap.ssid}>
          {(ap: AP) => <Network ap={ap} wifi={wifi} asking={asking} setAsking={setAsking} />}
        </For>
      </List>
      <label
        class="bloom-bare bloom-muted"
        xalign={0}
        visible={list.as((l) => l.length === 0)}
        label={enabled.as((e) => (e ? "Searching…" : "Wi-Fi is off"))}
      />
      <Sep />
      {bloomSwitchRow({ text: "Airplane Mode", icon: "flight", tone: "slate", on: planeOn, onToggle: setPlane })}
      {bloomRow({
        text: "Wi-Fi settings…",
        icon: "settings",
        tone: "slate",
        onClick: () => {
          closeCC()
          openSettings("wifi")
        },
      })}
    </Panel>
  )
}
