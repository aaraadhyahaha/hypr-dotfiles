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

// An app whose desktop entry names an image file can't be themed by name: its tile is named after the
// desktop id instead (svc.adopt). Asked each time, since the tile may be made after the app was read.
export function tileIcon(id: string | null | undefined, icon: Gio.Icon): Gio.Icon {
  const name = id?.replace(/\.desktop$/, "")
  if (!name || !(icon instanceof Gio.FileIcon)) return icon
  const theme = Gtk.IconTheme.get_for_display(Gdk.Display.get_default()!)
  return theme.has_icon(name) ? new Gio.ThemedIcon({ name }) : icon
}

/** the same for places that show an icon by its name or path */
export const tileName = (id: string | null | undefined, icon: string | null): string | null =>
  icon?.startsWith("/") ? (tileIcon(id, Gio.icon_new_for_string(icon)).to_string() ?? icon) : icon

// The Pane tile of the installed app these hints point to, else null: for places where the
// app's own image is better than another theme's icon (the tray).
export function paneAppIcon(...hints: (string | null | undefined)[]): Gio.Icon | null {
  const app = matchApp(hints, installed())
  if (!app) return null
  const theme = Gtk.IconTheme.get_for_display(Gdk.Display.get_default()!)
  const icon = tileIcon(app.id, app.icon)
  const file = theme.lookup_by_gicon(icon, 32, 1, Gtk.TextDirection.NONE, 0).get_file()
  return file?.get_path()?.includes("/Pane-") ? icon : null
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
  if (app) return tileIcon(app.id, app.icon)
  const theme = Gtk.IconTheme.get_for_display(Gdk.Display.get_default()!)
  const name = hints
    .flatMap((h) => (h ? [h, h.toLowerCase()] : []))
    .find((h) => theme.has_icon(h))
  return name ? new Gio.ThemedIcon({ name }) : null
}
