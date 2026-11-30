import { Gtk } from "ags/gtk4"
import { For } from "ags"
import { privacy, toggleMicMute } from "../../../service/privacy"
import type { AppUse, Kind } from "../../../service/privacyModel"
import Icon from "../../common/Icon"
import { appIcon } from "../../common/appIcon"
import { Motion, ENTER, onShow } from "../../common/motion"
import GlassSurface from "../../common/GlassSurface"

// Only exists while another app captures the mic, camera or screen. Tinted by the most
// sensitive kind in use; the popover lists who uses what (app icon, else the kind's glyph)
// and mutes the mic.

const KIND: Record<Kind, { icon: string; text: string }> = {
  screen: { icon: "screen_share", text: "Screen" },
  camera: { icon: "videocam", text: "Camera" },
  mic: { icon: "mic", text: "Microphone" },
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
        class="qs-pop"
        hasArrow={false}
        $={(self: Gtk.Popover) => onShow(self, motion, ENTER.popover)}
      >
        <Motion origin="top" $={(self) => (motion = self)}>
          <GlassSurface mode="regular">
            <box orientation={Gtk.Orientation.VERTICAL} class="menu privacy-menu" spacing={2}>
              <For each={privacy.as((p) => p.apps)}>
                {(a: AppUse) => {
                  const icon = appIcon(a.binary, a.app)
                  return (
                    <box class="privacy-row" spacing={12}>
                      {icon ? (
                        <image gicon={icon} pixelSize={20} />
                      ) : (
                        <Icon name={KIND[a.kinds[0]].icon} class={a.kinds[0]} />
                      )}
                      <label label={a.app} xalign={0} hexpand />
                      <label class="privacy-kinds" label={a.kinds.map((k) => KIND[k].text).join(" · ")} />
                    </box>
                  )
                }}
              </For>
              <button
                class="menu-item"
                visible={privacy.as((p) => p.mic)}
                onClicked={toggleMicMute}
              >
                <box spacing={12}>
                  <Icon name={privacy.as((p) => (p.micMuted ? "mic_off" : "mic"))} />
                  <label label={privacy.as((p) => (p.micMuted ? "Unmute microphone" : "Mute microphone"))} xalign={0} hexpand />
                </box>
              </button>
            </box>
          </GlassSurface>
        </Motion>
      </popover>
    </menubutton>
  )
}
