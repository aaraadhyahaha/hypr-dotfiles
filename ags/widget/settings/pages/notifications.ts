import { Accessor } from "ags"
import AstalNotifd from "gi://AstalNotifd"
import { prefs, updatePrefs } from "../../../service/prefs"
import type { Page } from "../types"

// reached only when read, so importing this page doesn't start the notification daemon
const dnd = new Accessor(
  () => AstalNotifd.get_default().dontDisturb,
  (changed) => {
    const notifd = AstalNotifd.get_default()
    const id = notifd.connect("notify::dont-disturb", changed)
    return () => notifd.disconnect(id)
  },
)

export const notifications: Page = {
  id: "notifications",
  title: "Notifications",
  icon: "notifications",
  groups: [
    [
      {
        kind: "switch",
        label: "Do Not Disturb",
        hint: "Critical alerts still show",
        value: dnd,
        set: (on) => (AstalNotifd.get_default().dontDisturb = on),
      },
      {
        kind: "segment",
        label: "Show for",
        value: prefs.as((p) => String(p.toastSeconds)),
        set: (v) => updatePrefs({ toastSeconds: Number(v) }),
        choices: [3, 5, 10].map((s) => ({ value: String(s), text: `${s} s` })),
      },
    ],
  ],
}
