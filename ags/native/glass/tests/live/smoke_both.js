// Live check: Gtk.Picture with a known 1920x60 pattern (top half) and GlassArea
// (bottom half) in one surface; also downloads GlassArea.texture and compares it
// to the pattern. Isolates GL render vs GTK compositing vs surface scale.
imports.gi.versions.Gtk = "4.0"
const { Gtk, Gdk, GLib, Gtk4LayerShell: LS, Glass } = imports.gi
const OUT = ARGV[0], FW = 1920, FH = 60
Gtk.init()
const buf = new Uint8Array(FW * FH * 4)
const expect = (x, y) => { const r = Math.min(x, y, FW-1-x, FH-1-y)
  return r === 0 ? [255,0,0] : r === 1 ? [0,255,0] : ((x < FW/2 ? x%2 : y%2) === 0 ? [255,255,255] : [0,0,0]) }
for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) buf.set([...expect(x, y), 255], (y*FW+x)*4)
const tex = Gdk.MemoryTexture.new(FW, FH, Gdk.MemoryFormat.R8G8B8A8, new GLib.Bytes(buf), FW*4)
const win = new Gtk.Window()
LS.init_for_window(win); LS.set_namespace(win, "glass-smoke"); LS.set_layer(win, LS.Layer.OVERLAY)
for (const e of [LS.Edge.TOP, LS.Edge.LEFT, LS.Edge.RIGHT]) LS.set_anchor(win, e, true)
LS.set_exclusive_zone(win, -1); LS.set_keyboard_mode(win, LS.KeyboardMode.NONE)
win.set_default_size(1, 100)
const box = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, homogeneous: true })
const pic = new Gtk.Picture({ paintable: tex, content_fit: Gtk.ContentFit.FILL, can_shrink: true, vexpand: true })
const area = new Glass.Area({ hexpand: true, vexpand: true, debug: true })
area.set_param("pattern", 1)
box.append(pic); box.append(area); win.set_child(box); win.present()
GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
  const t = area.texture
  let gl = "none"
  if (t) { const dl = new Gdk.TextureDownloader(t); dl.set_format(Gdk.MemoryFormat.R8G8B8A8)
    const [b] = dl.download_bytes(); const a = b.toArray(); let bad = 0
    for (let y = 0; y < t.get_height(); y++) for (let x = 0; x < t.get_width(); x++) {
      const e = expect(x, y), k = (y*t.get_width()+x)*4; if (a[k]!==e[0]||a[k+1]!==e[1]||a[k+2]!==e[2]) bad++ }
    gl = { size: [t.get_width(), t.get_height()], type: t.constructor.$gtype.name, mismatched_vs_pattern: bad } }
  print(JSON.stringify({ scale: win.get_surface().get_scale(), fb: [area.fbWidth, area.fbHeight],
    area_alloc: [area.get_width(), area.get_height()], area_y: area.compute_point(win, new imports.gi.Graphene.Point({x:0,y:0}))[1].y, gl_texture: gl }))
  GLib.spawn_command_line_sync(`grim -o eDP-1 -t ppm ${OUT}`)
  win.close(); imports.mainloop.quit(); return false
})
imports.mainloop.run()
