// Live check: GlassArea alone on a bar-shaped overlay layer surface (top, full width,
// height ARGV[0] logical), then a full-output grim capture to ARGV[1] (ppm).
// Prints scale/fb size as JSON. Run via smoke.sh.
imports.gi.versions.Gtk = "4.0"
const { Gtk, GLib, Gtk4LayerShell: LS, Glass } = imports.gi
const H = parseInt(ARGV[0] ?? "48"), OUT = ARGV[1]
Gtk.init()
const win = new Gtk.Window()
LS.init_for_window(win)
LS.set_namespace(win, "glass-smoke")
LS.set_layer(win, LS.Layer.OVERLAY)
for (const e of [LS.Edge.TOP, LS.Edge.LEFT, LS.Edge.RIGHT]) LS.set_anchor(win, e, true)
LS.set_exclusive_zone(win, -1)
LS.set_keyboard_mode(win, LS.KeyboardMode.NONE)
win.set_default_size(1, H)
const area = new Glass.Area({ hexpand: true, vexpand: true, debug: true })
area.set_param("pattern", 1)
win.set_child(area)
win.present()
GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
  const err = area.get_error()
  print(JSON.stringify({ logical: [area.get_width(), area.get_height()], fb: [area.fbWidth, area.fbHeight],
    scale: area.surfaceScale, renderer: win.get_renderer().constructor.$gtype.name,
    error: err?.message ?? null }))
  GLib.spawn_command_line_sync(`grim -o eDP-1 -t ppm ${OUT}`)
  win.close(); imports.mainloop.quit(); return false
})
imports.mainloop.run()
