import { Gtk } from "ags/gtk4"
import { For } from "ags"
import { privacy, toggleMicMute } from "../../../service/privacy"
import type { AppUse, Kind } from "../../../service/privacyModel"
import Icon from "../../common/Icon"
import { appIcon } from "../../common/appIcon"
import { Motion } from "../../common/motion"
import { bloomEnter, bloomRow } from "../../common/bloom"

// Only exists while another app captures the mic, camera or screen. Tinted by the most
// sensitive kind in use; the popover lists who uses what (app icon, else the kind's glyph)
// and mutes the mic.

const KIND: Record<Kind, { icon: string; text: string }> = {
  screen: { icon: "screen_share", text: "Screen" },
  camera: { icon: "videocam", text: "Camera" },
  mic: { icon: "mic", text: "Microphone" },
}

const TONE: Record<Kind, string> = {
  screen: "violet",
  camera: "green",
  mic: "orange",
}

export default function Privacy() {
  let motion: Motion

  const kindIcon = (k: Kind) => (
    <box visible={privacy.as((p) => p[k])}>
      <Icon name={k === "mic" ? privacy.as((p) => (p.micMuted ? "mic_off" : "mic")) : KIND[k].icon} class={k} />
    </box>
  )

  return (
    <menubutton
      class={privacy.as((p) => `privacy ${p.level}${p.micMuted ? " muted" : ""}`)}
      visible={privacy.as((p) => p.level !== "none")}
      tooltipText={privacy.as((p) => p.apps.map((a) => a.app).join(", "))}
    >
      <box spacing={4}>
        <box class="rec-dot pulse" valign={Gtk.Align.CENTER} />
        {kindIcon("screen")}
        {kindIcon("camera")}
        {kindIcon("mic")}
      </box>
      <popover
        class="bloom-pop"
        hasArrow={false}
        $={(self: Gtk.Popover) => bloomEnter(self, motion, "top-right")}
      >
        <Motion origin="top" $={(self) => (motion = self)}>
          <box orientation={Gtk.Orientation.VERTICAL} class="bloom privacy-menu" widthRequest={260} spacing={6}>
            <For each={privacy.as((p) => p.apps)}>
              {(a: AppUse) => {
                const icon = appIcon(a.binary, a.app)
                return (
                  <box class={`bloom-card privacy-row tone-${TONE[a.kinds[0]]}`} spacing={12}>
                    {icon ? (
                      <image gicon={icon} pixelSize={20} />
                    ) : (
                      <Icon name={KIND[a.kinds[0]].icon} />
                    )}
                    <label label={a.app} xalign={0} hexpand />
                    <label class="privacy-kinds bloom-muted" label={a.kinds.map((k) => KIND[k].text).join(", ")} />
                  </box>
                )
              }}
            </For>
            <box visible={privacy.as((p) => p.mic)} homogeneous>
              {bloomRow({
                icon: privacy.as((p) => (p.micMuted ? "mic_off" : "mic")),
                text: privacy.as((p) => (p.micMuted ? "Unmute microphone" : "Mute microphone")),
                tone: "orange",
                onClick: toggleMicMute,
              })}
            </box>
          </box>
        </Motion>
      </popover>
    </menubutton>
  )
}
