import { Gtk } from "ags/gtk4"
import { createBinding, createState, For } from "ags"
import { interval } from "ags/time"
import Pango from "gi://Pango"
import AstalNotifd from "gi://AstalNotifd"
import { ModulePopover, Round, cells } from "../../common/modules"
import { CELL, GAP } from "../quicksettings/cc"
import Sep from "../common/Sep"
import { openSettings } from "../../settings/open"
import { contextMenu } from "../common/barMenu"
import { Hairline, Head, PanelRow } from "../status/panelParts"
import Clock from "./Clock"
import DateCalendar from "./DateCalendar"
import Icon from "../../common/Icon"
import NotifRow from "../../notifications/NotifRow"
import { groupByApp, notifSummary, relTime } from "../../notifications/model"

let toggleFn = () => {}
export const toggleDateMenu = () => toggleFn()
// toasts drop from the clock too: while the notification center is open, it shows them instead
export const [dateMenuOpen, setDateMenuOpen] = createState(false)

const nowSec = () => Math.floor(Date.now() / 1000)

export const DATE_MENU = { class: "datemenu-panel", width: 8, height: 400 }

// Grouped notifications beside a calendar, as glass modules on the Control Center's grid (core.modules):
// for the popover below or a panel of the menu bar (status/corner.ts)
export function dateModules(closeDate = () => {}) {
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

  // what is waiting, and Clear
  const head = () => (
    <box class="cc-mod cc-capsule" widthRequest={cells(3)} heightRequest={CELL} spacing={10}>
      <box class="notif-lead" valign={Gtk.Align.CENTER}>
        <Icon name="notifications" fill class="cc-fill cc-disc" />
      </box>
      <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} hexpand>
        <label class="cc-title" xalign={0} label="Notifications" />
        <label class="cc-sub" xalign={0} label={groups.as((g) => notifSummary(g))} />
      </box>
      <button
        class="cc-fill glass-solid cc-ctl notif-clear"
        valign={Gtk.Align.CENTER}
        visible={some}
        tooltipText="Clear All"
        onClicked={() => list.get().forEach((n) => n.dismiss())}
      >
        <Icon name="delete" fill />
      </button>
    </box>
  )

  // takes the calendar's height and scrolls inside it, so the popover never resizes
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
              <box class="notif-group" orientation={Gtk.Orientation.VERTICAL} spacing={8}>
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
                  <NotifRow n={n} showApp={false} />
                ))}
              </box>
            )}
          </For>
        </box>
      </scrolledwindow>
    </box>
  )

  const modules = () => (
    <box spacing={GAP}>
      <box orientation={Gtk.Orientation.VERTICAL} spacing={GAP}>
        <box spacing={GAP}>
          {head()}
          <Round
            icon="do_not_disturb_on"
            label="Do Not Disturb"
            on={dnd}
            onClick={() => (notifd.dontDisturb = !notifd.dontDisturb)}
          />
        </box>
        {notifications()}
      </box>
      <DateCalendar onReady={(api) => (calendar = api)} />
    </box>
  )
  // the same on the menu bar's own card: two columns, laid out like its menus
  const flat = () => (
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
      <DateCalendar flat onReady={(api) => (calendar = api)} />
    </box>
  )
  return { onVisible, modules, flat }
}

// clock and bell in one bar item
export default function DateMenu() {
  const notifd = AstalNotifd.get_default()
  const list = createBinding(notifd, "notifications")
  const dnd = createBinding(notifd, "dontDisturb")
  const some = list.as((l) => l.length > 0)
  const { onVisible, modules } = dateModules()

  return (
    <menubutton
      class="datemenu"
      $={(self) => {
        toggleFn = () => (self.active = !self.active)
        contextMenu(() => [
          { icon: "do_not_disturb_on", text: "Do Not Disturb", on: notifd.dontDisturb, act: () => (notifd.dontDisturb = !notifd.dontDisturb) },
          { icon: "delete", text: "Clear Notifications", act: () => notifd.get_notifications().forEach((n) => n.dismiss()) },
          { icon: "settings", text: "Notification Settings", act: () => openSettings("notifications") },
        ])(self as Gtk.MenuButton)
      }}
    >
      <box>
        <Clock />
        <Sep />
        <box class="bell">
          <Icon name={dnd.as((d) => (d ? "notifications_off" : "notifications"))} fill />
          <label
            class="count"
            valign={Gtk.Align.CENTER}
            visible={some}
            label={list.as((l) => String(l.length))}
          />
        </box>
      </box>
      <ModulePopover {...DATE_MENU} onVisible={onVisible}>
        {modules()}
      </ModulePopover>
    </menubutton>
  )
}
