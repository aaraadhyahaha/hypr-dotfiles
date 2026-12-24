import Gio from "gi://Gio"
import { Gdk, Gtk } from "ags/gtk4"
import { cleanName, matchApp, type AppEntry } from "./appIconModel"

type Entry = AppEntry & { icon: Gio.Icon }

let apps: Entry[] | null = null
const monitor = Gio.AppInfoMonitor.get()
monitor.connect("changed", () => (apps = null))

function installed(): Entry[] {
  apps ??= Gio.AppInfo.get_all().flatMap((a) => {
    const icon = a.get_icon()
    if (!icon) return []
    const info = a as unknown as { get_startup_wm_class(): string | null }
    return [
      {
        id: a.get_id() ?? "",
        wmClass: info.get_startup_wm_class?.(),
        name: a.get_name(),
        exec: a.get_executable(),
        icon,
      },
    ]
  })
  return apps
}

// The Pane tile of the installed app these hints point to, else null: for places where the
// app's own image is better than another theme's icon (the tray).
export function paneAppIcon(...hints: (string | null | undefined)[]): Gio.Icon | null {
  const app = matchApp(hints, installed())
  if (!app) return null
  const theme = Gtk.IconTheme.get_for_display(Gdk.Display.get_default()!)
  const file = theme.lookup_by_gicon(app.icon, 32, 1, Gtk.TextDirection.NONE, 0).get_file()
  return file?.get_path()?.includes("/Pane-") ? app.icon : null
}

// The installed app's own name, tidied ("firefox" → "Firefox"), else null.
export function appName(...hints: (string | null | undefined)[]): string | null {
  const app = matchApp(hints, installed())
  return app?.name ? cleanName(app.name, app.id) : null
}

// The icon of the app these hints point to: its desktop entry's, else a theme icon named
// like a hint, else null so the caller shows its own fallback.
export function appIcon(...hints: (string | null | undefined)[]): Gio.Icon | null {
  const app = matchApp(hints, installed())
  if (app) return app.icon
  const theme = Gtk.IconTheme.get_for_display(Gdk.Display.get_default()!)
  const name = hints
    .flatMap((h) => (h ? [h, h.toLowerCase()] : []))
    .find((h) => theme.has_icon(h))
  return name ? new Gio.ThemedIcon({ name }) : null
}
