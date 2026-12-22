import { Gtk } from "ags/gtk4"
import { Accessor, createBinding, createComputed, For, onCleanup } from "ags"
import Pango from "gi://Pango"
import AstalWp from "gi://AstalWp?version=0.1"
import Icon from "../../common/Icon"
import { appIcon } from "../../common/appIcon"
import { bloomRow } from "../../common/bloom"
import { openSettings } from "../../settings/open"
import { closeCC } from "./cc"
import { Panel, Row, Section, Sep } from "./Panel"
import { byName, full, outputIcon, shortNames } from "./audio"

type Endpoint = AstalWp.Endpoint
type Stream = AstalWp.Stream

function DeviceRow({ e, icon, names }: { e: Endpoint; icon: string; names: Accessor<Map<AstalWp.Node, string>> }) {
  const selected = createBinding(e, "isDefault")
  return (
    <Row
      icon={icon}
      title={names.as((m) => m.get(e) ?? full(e))}
      selected={selected}
      end={
        <box visible={selected}>
          <Icon name="check" class="pnl-row-check" />
        </box>
      }
      onClick={() => e.set_is_default(true)}
    />
  )
}

// app icon (else its initial) · name / 6px volume track
function AppRow({ s }: { s: Stream }) {
  const volume = createBinding(s, "volume")
  const name = s.get_pw_property("application.name") || s.name || s.description || "App"
  const icon = appIcon(
    s.get_pw_property("application.icon-name"),
    s.get_pw_property("pipewire.access.portal.app_id"),
    s.get_pw_property("application.id"),
    s.get_pw_property("application.process.binary"),
    name,
  )
  return (
    <box class="pnl-app" spacing={12}>
      {icon ? (
        <image gicon={icon} pixelSize={24} valign={Gtk.Align.CENTER} />
      ) : (
        <label class="pnl-app-tile" valign={Gtk.Align.CENTER} label={name.charAt(0).toUpperCase()} />
      )}
      <box orientation={Gtk.Orientation.VERTICAL} hexpand spacing={6}>
        <label class="pnl-app-name" xalign={0} ellipsize={Pango.EllipsizeMode.END} label={name} />
        <Gtk.Scale
          class="bloom-slider"
          hexpand
          drawValue={false}
          $={(self) => {
            self.set_range(0, 1)
            self.set_value(volume.get())
            onCleanup(
              volume.subscribe(() => {
                if (Math.abs(self.get_value() - volume.get()) > 0.005) self.set_value(volume.get())
              }),
            )
            self.connect("change-value", (_, _scroll, v) => {
              s.volume = Math.max(0, Math.min(1, v))
              return false
            })
          }}
        />
      </box>
    </box>
  )
}

export default function AudioPanel() {
  const audio = AstalWp.get_default()!.audio
  const speakers = createBinding(audio, "speakers").as(byName)
  const mics = createBinding(audio, "microphones").as(byName)
  const names = createComputed(() => shortNames([...speakers(), ...mics()]))
  const apps = createBinding(audio, "streams").as((l) =>
    (l ?? []).filter((s) => s.mediaClass === AstalWp.MediaClass.STREAM_OUTPUT_AUDIO),
  )

  return (
    <Panel tone="blue" title="Audio">
      <Section label="Output" />
      <box orientation={Gtk.Orientation.VERTICAL} spacing={2}>
        <For each={speakers}>
          {(e: Endpoint) => <DeviceRow e={e} icon={outputIcon(e)} names={names} />}
        </For>
      </box>
      <Section label="Input" />
      <box orientation={Gtk.Orientation.VERTICAL} spacing={2}>
        <For each={mics}>{(e: Endpoint) => <DeviceRow e={e} icon="mic" names={names} />}</For>
      </box>
      <box orientation={Gtk.Orientation.VERTICAL} spacing={2} visible={apps.as((l) => l.length > 0)}>
        <Section label="Applications" />
        <box orientation={Gtk.Orientation.VERTICAL} spacing={2}>
          <For each={apps}>{(s: Stream) => <AppRow s={s} />}</For>
        </box>
      </box>
      <Sep />
      {bloomRow({
        text: "Sound settings…",
        icon: "settings",
        tone: "slate",
        onClick: () => {
          closeCC()
          openSettings("sound")
        },
      })}
    </Panel>
  )
}
