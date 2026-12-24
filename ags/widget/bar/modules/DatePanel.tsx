import { Gtk } from "ags/gtk4"
import { createBinding, createState, For } from "ags"
import { interval, timeout } from "ags/time"
import Pango from "gi://Pango"
import AstalNotifd from "gi://AstalNotifd"
import { cells } from "../../common/modules"
import { openSettings } from "../../settings/open"
import { Hairline, Head, PanelRow } from "../status/panelParts"
import DateCalendar from "./DateCalendar"
import Icon from "../../common/Icon"
import { LAYER_GONE } from "../../common/motion"
import NotifRow from "../../notifications/NotifRow"
import { openNotification } from "../../notifications/open"
import { groupByApp, notifSummary, relTime } from "../../notifications/model"

// toasts drop from the clock too: while the notification center is open, it shows them instead
export const [dateMenuOpen, setDateMenuOpen] = createState(false)

const nowSec = () => Math.floor(Date.now() / 1000)

export const DATE_MENU = { class: "datemenu-panel" }

// Grouped notifications beside a calendar: the clock's panel on the menu bar (status/corner.ts)
export function datePanel(closeDate: () => void) {
  const notifd = AstalNotifd.get_default()
  const list = createBinding(notifd, "notifications")
  const dnd = createBinding(notifd, "dontDisturb")
  const groups = list.as((l) => groupByApp(l))
  const some = list.as((l) => l.length > 0)
  const [now, setNow] = createState(nowSec())
  let calendar: { reset: () => void } | undefined // the panel is told it shows before it is built
  let ticker: { cancel: () => void } | null = null

  const onVisible = (visible: boolean) => {
    setDateMenuOpen(visible)
    ticker?.cancel()
    ticker = null
    if (!visible) return
    // ages only tick while someone can see them
    setNow(nowSec())
    ticker = interval(30_000, () => setNow(nowSec()))
    calendar?.reset()
  }

  // the panel has the keyboard: it goes first, or the window it brings forward would not get it
  const open = (n: AstalNotifd.Notification) => {
    closeDate()
    timeout(LAYER_GONE, () => openNotification(n))
  }

  // scrolls inside its place, so the panel never resizes
  const notifications = () => (
    <box class="cc-mod cc-card notif-card" widthRequest={cells(4)} vexpand>
      <box
        class="empty"
        orientation={Gtk.Orientation.VERTICAL}
        spacing={8}
        hexpand
        valign={Gtk.Align.CENTER}
        visible={some.as((s) => !s)}
      >
        <Icon name="notifications" fill />
        <label class="cc-sub" label="You're all caught up" />
      </box>
      <scrolledwindow
        hexpand
        vexpand
        overflow={Gtk.Overflow.HIDDEN}
        hscrollbarPolicy={Gtk.PolicyType.NEVER}
        visible={some}
      >
        <box orientation={Gtk.Orientation.VERTICAL} spacing={14}>
          <For each={groups}>
            {(g) => (
              <box class="notif-group" orientation={Gtk.Orientation.VERTICAL} spacing={2}>
                <box class="group-head" spacing={6}>
                  <label class="cc-title" xalign={0} ellipsize={Pango.EllipsizeMode.END} label={g.app} />
                  <label class="cc-sub" hexpand xalign={0} label={now.as((t) => relTime(t, g.items[0].time))} />
                  <button
                    class="x"
                    valign={Gtk.Align.CENTER}
                    tooltipText="Clear"
                    onClicked={() => g.items.forEach((n) => n.dismiss())}
                  >
                    <Icon name="close" />
                  </button>
                </box>
                {g.items.map((n) => (
                  <NotifRow n={n} showApp={false} onOpen={() => open(n)} />
                ))}
              </box>
            )}
          </For>
        </box>
      </scrolledwindow>
    </box>
  )

  // two columns, laid out like the menus
  const content = () => (
    <box>
      <box orientation={Gtk.Orientation.VERTICAL} widthRequest={cells(4)}>
        <Head text="Notifications" note={groups.as((g) => notifSummary(g))} />
        {notifications()}
        <Hairline />
        <PanelRow icon="do_not_disturb_on" text="Do Not Disturb" on={dnd} onClick={() => (notifd.dontDisturb = !notifd.dontDisturb)} />
        <PanelRow icon="clear_all" text="Clear Notifications" sensitive={some} onClick={() => list.get().forEach((n) => n.dismiss())} />
        <PanelRow icon="settings" text="Notification Settings…" onClick={() => (closeDate(), openSettings("notifications"))} />
      </box>
      <box class="mb-vr" />
      <DateCalendar onReady={(api) => (calendar = api)} />
    </box>
  )
  return { onVisible, content }
}
