import { createBinding, createComputed, With } from "ags"
import Pango from "gi://Pango?version=1.0"
import AstalHyprland from "gi://AstalHyprland"
import AstalMpris from "gi://AstalMpris"
import { appName } from "../../common/appIcon"
import { windowLabel } from "../barModel"
import { GLASS } from "../glass/config"

export default function WindowTitle() {
  const hypr = AstalHyprland.get_default()
  const focused = createBinding(hypr, "focusedClient")
  const players = createBinding(AstalMpris.get_default(), "players")

  return (
    <box>
      <With value={focused}>
        {(client) => {
          if (!client) return
          const cls = createBinding(client, "class")
          const title = createBinding(client, "title")
          return (
            <box class="wintitle">
              <label
                // classic bar: a 0-char natural width + hexpand fills what's left of the bar's
                // start half, so a long title ellipsizes instead of shoving the centred pills off
                // centre (GtkCenterBox gives its start child its full natural width).
                // glass (bar.glass): the start pill hugs its content, so the title is capped
                // instead, or it would stretch the pill toward the centre.
                hexpand={!GLASS.enabled}
                xalign={0}
                maxWidthChars={GLASS.enabled ? 48 : 0}
                ellipsize={Pango.EllipsizeMode.END}
                // "kitty — ~/.config/ags", only the app while a media pill shares the bar;
                // title goes null while a closing client is torn down
                label={createComputed(() =>
                  windowLabel(appName(cls()) ?? cls(), title(), players().length > 0),
                )}
              />
            </box>
          )
        }}
      </With>
    </box>
  )
}
