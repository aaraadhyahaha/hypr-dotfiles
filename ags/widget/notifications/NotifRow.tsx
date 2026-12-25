import { Gdk, Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import Pango from "gi://Pango"
import AstalNotifd from "gi://AstalNotifd"
import Icon from "../common/Icon"
import { appIcon } from "../common/appIcon"
import { relTime } from "./model"
import { canOpen } from "./open"
import { opened } from "../../service/opened"

const CRITICAL = 2
const BODY_LINES = 2 // in a group; the rest is in its tooltip

const isFile = (s: string) => s.startsWith("/") || s.startsWith("file://")

// bodies are allowed a subset of Pango markup, but apps often send bare `&` or `<`
function safeMarkup(text: string) {
  try {
    Pango.parse_markup(text, -1, "\0")
    return text
  } catch {
    return GLib.markup_escape_text(text, -1)
  }
}

// 32px tile: the notification's image, else the sending app's icon, else a symbol on the
// secondary container. An app's icon has its own shape, so it fills the tile (`bare`).
function Tile({ n }: { n: AstalNotifd.Notification }) {
  const picture = n.image || (isFile(n.appIcon) ? n.appIcon : "")
  const app = picture ? null : appIcon(n.desktopEntry, n.appIcon, n.appName)
  const inner = isFile(picture) ? (
    <image class="notif-image" file={picture.replace(/^file:\/\//, "")} halign={Gtk.Align.CENTER} />
  ) : picture ? (
    <image class="notif-app-icon" iconName={picture} halign={Gtk.Align.CENTER} />
  ) : app ? (
    <image class="notif-image" gicon={app} halign={Gtk.Align.CENTER} />
  ) : (
    <Icon name={n.urgency === CRITICAL ? "warning" : "notifications"} fill halign={Gtk.Align.CENTER} />
  )
  return (
    <box class={app ? "notif-tile bare" : "notif-tile"} valign={Gtk.Align.START} homogeneous>
      {inner}
    </box>
  )
}

// its buttons take their own clicks and keys
function openOn(row: Gtk.Widget, open: () => void) {
  row.set_cursor_from_name("pointer")
  const click = new Gtk.GestureClick()
  click.connect("released", (_, _n, x, y) => {
    const hit = row.pick(x, y, Gtk.PickFlags.DEFAULT)
    if (hit && !(hit instanceof Gtk.Button) && !hit.get_ancestor(Gtk.Button.$gtype)) open()
  })
  row.add_controller(click)
  const key = new Gtk.EventControllerKey()
  key.connect("key-pressed", (_, keyval: number) => {
    if (!row.has_focus || (keyval !== Gdk.KEY_Return && keyval !== Gdk.KEY_KP_Enter && keyval !== Gdk.KEY_space)) return false
    open()
    return true
  })
  row.add_controller(key)
}

// One notification: icon, app, summary, body, action buttons and a dismiss button.
// `onDone` runs after an action is invoked (toasts use it to leave).
// `showApp` is off inside a group, whose header already names the app (and whose
// rows only show their dismiss button on hover). `toast`: the time stands before the dismiss
// button, which only takes the toast away, and actions sit at their own width.
// `onOpen`: a click on the row or Enter opens it, when there is something to open (a toast
// handles its own click).
export default function NotifRow({
  n,
  onDone,
  onOpen,
  showApp = true,
  toast = false,
}: {
  n: AstalNotifd.Notification
  onDone?: () => void
  onOpen?: () => void
  showApp?: boolean
  toast?: boolean
}) {
  const actions = n.actions.filter((a) => a.id !== "default")
  // a wrapping label asks for its whole line as natural width: keep that small in a toast so
  // the toast's 360px min-width sets the width, and the labels wrap to fill it
  const cap = toast ? 20 : -1
  const opens = !!onOpen && canOpen(n)

  return (
    <box
      class={["notif", n.urgency === CRITICAL && "critical", opens && "opens"].filter(Boolean).join(" ")}
      spacing={10}
      focusable={opens}
      $={(self) => opens && openOn(self, onOpen!)}
    >
      <Tile n={n} />
      <box orientation={Gtk.Orientation.VERTICAL} hexpand spacing={3}>
        <box spacing={6}>
          {showApp ? (
            <label class="app" hexpand xalign={0} label={n.appName} />
          ) : (
            <label class="summary" hexpand xalign={0} wrap wrapMode={Pango.WrapMode.WORD_CHAR} label={n.summary} />
          )}
          {toast && <label class="notif-time" label={relTime(Math.floor(Date.now() / 1000), n.time)} />}
          <button class="x" valign={Gtk.Align.START} tooltipText="Dismiss" onClicked={() => (toast ? onDone?.() : n.dismiss())}>
            <Icon name="close" />
          </button>
        </box>
        <label class="summary" xalign={0} wrap wrapMode={Pango.WrapMode.WORD_CHAR} maxWidthChars={cap} visible={showApp} label={n.summary} />
        <label
          class="notif-body"
          xalign={0}
          wrap
          wrapMode={Pango.WrapMode.WORD_CHAR}
          maxWidthChars={cap}
          lines={showApp ? -1 : BODY_LINES}
          ellipsize={showApp ? Pango.EllipsizeMode.NONE : Pango.EllipsizeMode.END}
          tooltipMarkup={showApp || !n.body ? "" : safeMarkup(n.body)}
          useMarkup
          visible={!!n.body}
          label={n.body ? safeMarkup(n.body) : ""}
        />
        <box
          class="actions"
          spacing={toast ? 6 : 4}
          homogeneous={!toast}
          halign={toast ? Gtk.Align.START : Gtk.Align.FILL}
          visible={actions.length > 0}
        >
          {actions.map((a) => (
            <button
              onClicked={() => {
                opened() // "Reply", "Open": the app may bring its window
                n.invoke(a.id)
                onDone?.()
              }}
            >
              <label label={a.label} />
            </button>
          ))}
        </box>
      </box>
    </box>
  )
}
