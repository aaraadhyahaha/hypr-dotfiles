import { Gtk } from "ags/gtk4"
import { For } from "ags"
import Pango from "gi://Pango"
import { privacy, toggleMicMute } from "../../../service/privacy"
import type { AppUse, Kind } from "../../../service/privacyModel"
import Icon from "../../common/Icon"
import { appIcon } from "../../common/appIcon"
import { Action, ModulePopover } from "../../common/modules"

// Only exists while another app captures the mic, camera or screen. Tinted by the most
// sensitive kind in use; the popover lists who uses what (app icon, else the kind's glyph)
// and mutes the mic.

const KIND: Record<Kind, { icon: string; text: string }> = {
  screen: { icon: "screen_share", text: "Screen" },
  camera: { icon: "videocam", text: "Camera" },
  mic: { icon: "mic", text: "Microphone" },
}

export default function Privacy() {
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
      <ModulePopover class="privacy-menu" height={260}>
        <box class="cc-mod cc-card" orientation={Gtk.Orientation.VERTICAL} spacing={12}>
          <For each={privacy.as((p) => p.apps)}>
            {(a: AppUse) => {
              const icon = appIcon(a.binary, a.app)
              return (
                <box spacing={12}>
                  {icon ? <image gicon={icon} pixelSize={20} /> : <Icon name={KIND[a.kinds[0]].icon} fill class="privacy-glyph" />}
                  <label class="cc-title" label={a.app} xalign={0} hexpand ellipsize={Pango.EllipsizeMode.END} />
                  <label class="cc-sub" label={a.kinds.map((k) => KIND[k].text).join(", ")} />
                </box>
              )
            }}
          </For>
        </box>
        <Action
          visible={privacy.as((p) => p.mic)}
          icon={privacy.as((p) => (p.micMuted ? "mic_off" : "mic"))}
          title={privacy.as((p) => (p.micMuted ? "Unmute Microphone" : "Mute Microphone"))}
          width={4}
          onClick={toggleMicMute}
        />
      </ModulePopover>
    </menubutton>
  )
}
