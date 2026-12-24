import app from "ags/gtk4/app"
import { Astal, Gtk } from "ags/gtk4"
import { createRoot } from "ags"
import { timeout } from "ags/time"
import { Motion, ENTER, LEAVE, MOTION } from "../common/motion"
import AstalNotifd from "gi://AstalNotifd"
import NotifRow from "../notifications/NotifRow"
import GlassSurface from "../common/GlassSurface"
import { toastTimeout } from "../notifications/model"
import { dateMenuOpen } from "../bar/modules/DateMenu"
import { onDesk } from "../../service/desk"
import { focusMode } from "../../service/focusMode"
import { prefs } from "../../service/prefs"
import { MENUBAR } from "../bar/menubar/config"

// after the Desk, only this many held toasts come up; the rest wait in the notification center
const HELD_MAX = 3
// timers are why you're at the Desk: their alerts are never held
const TIMERS = new Set(["pomodoro", "timer", "continuum"])

export default function Toasts() {
  const notifd = AstalNotifd.get_default()
  const live = new Map<number, { leave: (instant?: boolean) => void }>()
  let held: number[] = []
  let win: Astal.Window
  let box: Gtk.Box

  const show = (n: AstalNotifd.Notification) => {
    live.get(n.id)?.leave(true) // same id = replaced: drop the old one instantly

    const w = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL })
    w.add_css_class("toast")
    if (n.urgency === AstalNotifd.Urgency.CRITICAL) w.add_css_class("critical")
    // built in its own root so its bindings are disposed when the toast leaves
    let dispose = () => {}
    w.append(
      createRoot((d) => {
        dispose = d
        return NotifRow({ n, onDone: () => leave(), toast: true }) as Gtk.Widget
      }),
    )

    let gone = false
    let resolved = 0
    const leave = (instant = false) => {
      if (gone) return
      gone = true
      live.delete(n.id)
      const finish = () => {
        n.disconnect(resolved)
        dispose()
        box.remove(slot)
        if (!box.get_first_child()) win.visible = false
      }
      if (instant) return finish()
      // back up under the bar, then collapse the empty slot so the toasts below glide up
      motion.animate({
        ...LEAVE.drop,
        done: () => {
          // last one out: the window hides, nothing to glide
          if (box.get_first_child() === slot && !slot.get_next_sibling()) return finish()
          slot.revealChild = false
          timeout(MOTION.base, finish)
        },
      })
    }

    const click = new Gtk.GestureClick()
    click.connect("pressed", (_, _n, x, y) => {
      // buttons (actions, dismiss) handle their own click; the body press must not remove them mid-click
      const hit = w.pick(x, y, Gtk.PickFlags.DEFAULT)
      if (hit && (hit instanceof Gtk.Button || hit.get_ancestor(Gtk.Button.$gtype))) return
      leave()
    })
    w.add_controller(click)

    // the toast drops from under the clock, where the notification center is: the window clips it at the bar.
    // No fade, so the compositor blur travels with the glass instead of popping in.
    const motion = new Motion()
    motion.append(GlassSurface({ mode: "regular", children: w as unknown as JSX.Element }) as unknown as Gtk.Widget)
    const slot = new Gtk.Revealer({
      transitionType: Gtk.RevealerTransitionType.SLIDE_UP,
      transitionDuration: MOTION.base,
      revealChild: true,
      child: motion,
    })

    live.set(n.id, { leave })
    motion.animate(ENTER.drop)
    box.append(slot)
    win.visible = true
    const ms = toastTimeout(n, prefs.get().toastSeconds * 1000)
    if (ms !== null) timeout(ms, () => leave())
    resolved = n.connect("resolved", () => leave())
  }

  const quiet = () => onDesk.get() || focusMode.get()

  notifd.connect("notified", (_, id) => {
    const n = notifd.get_notification(id)
    // DND silences toasts but keeps history; critical ones still get through
    if (!n || (notifd.dontDisturb && n.urgency !== AstalNotifd.Urgency.CRITICAL)) return
    // the Desk and focus mode hold them until you leave
    if (quiet() && n.urgency !== AstalNotifd.Urgency.CRITICAL && !TIMERS.has((n.appName ?? "").toLowerCase())) {
      held = [...held.filter((h) => h !== id), id]
      return
    }
    if (!dateMenuOpen.get()) show(n)
  })

  const release = () => {
    if (quiet()) return
    // one dismissed or withdrawn meanwhile is gone from notifd
    const waiting = held.map((id) => notifd.get_notification(id)).filter((n) => n !== null)
    held = []
    waiting.slice(-HELD_MAX).forEach(show)
  }
  onDesk.subscribe(release)
  focusMode.subscribe(release)

  // opening the notification center: they are in there
  dateMenuOpen.subscribe(() => dateMenuOpen.get() && [...live.values()].forEach((t) => t.leave(true)))

  // anchored to the top alone, the layer is centred: under the clock
  const { TOP, RIGHT } = Astal.WindowAnchor
  // the menu bar's clock is in the corner. A toast has 12px of room beside it (_toasts.scss), and the
  // clock's text ends 14px from the edge
  const corner = MENUBAR.enabled ? { anchor: TOP | RIGHT, marginRight: 2 } : { anchor: TOP }

  return (
    <window
      $={(self) => (win = self)}
      visible={false}
      name="toasts"
      namespace="toasts"
      class="Toasts"
      layer={Astal.Layer.OVERLAY}
      {...corner}
      application={app}
    >
      <box $={(self) => (box = self)} orientation={Gtk.Orientation.VERTICAL} />
    </window>
  )
}