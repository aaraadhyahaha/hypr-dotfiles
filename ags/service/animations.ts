import Gio from "gi://Gio"
import { Gtk } from "ags/gtk4"
import { createState } from "ags"
import { execAsync } from "ags/process"

// One switch for every animation: GNOME's `enable-animations` setting. It is the only saved state.
// GTK apps follow it themselves; the shell's own motion asks `animationsOn()` (common/motion.ts);
// Hyprland reads it as its config loads (hypr/conf/animations.lua) and is told about changes here,
// whoever makes them.
const KEY = "enable-animations"
const settings = new Gio.Settings({ schemaId: "org.gnome.desktop.interface" })

export const [reduceMotion, setState] = createState(!settings.get_boolean(KEY))

// set directly, so the shell doesn't depend on a settings portal to hear about it
const syncGtk = (on: boolean) => {
  const gtk = Gtk.Settings.get_default()
  if (gtk) gtk.gtkEnableAnimations = on
}

settings.connect(`changed::${KEY}`, () => {
  const on = settings.get_boolean(KEY)
  setState(!on)
  syncGtk(on)
  execAsync(["hyprctl", "eval", `hl.config({ animations = { enabled = ${on} } })`]).catch(console.error)
})
syncGtk(settings.get_boolean(KEY))

export const toggleReduceMotion = () => settings.set_boolean(KEY, reduceMotion.get())
