import app from "ags/gtk4/app"
import { Astal, Gtk } from "ags/gtk4"
import { type Accessor } from "ags"
import { GLASS } from "../bar/glass/config"
import { BarGlass, MAX_SHAPES, type GlassMode, type PlatterKind, type TintSpec } from "../bar/glass/glass"
import { glassAvailable } from "../bar/glass/lib"

// GlassSurface (core.glass-surface): Liquid Glass for any panel, card or popover beyond the bar.
// Converting an element is wrapping it and picking the mode:
//
//   <GlassSurface mode="regular"><box class="osd">…</box></GlassSurface>
//
// - "regular": can appear over windows. Same shader, refraction off: tint, rim, specular, ink
//   flipping, nested highlight capsules and the lens ramp-in over Hyprland's blur.
// - "full": only ever over the wallpaper (desktop cards): refracts it like the bar.
//   `mode` may be an Accessor (the desktop cards go regular in edit mode).
//
// `shapes` (class → radius) splits the surface into several shapes: each matching widget under
// the content is its own glass with its own ink and highlights, and the content draws none.
//
// Otherwise the one child is the content and also the glass's shape: its bounds, at `radius`.
// Its own CSS fill goes transparent (`.glass-surface.live > .glass-content`); its items' hover /
// open / on / selected states become highlights (glass.ts › wantedSurface); `platters` are
// static nested glass (cards, tiles) under them. A selected `.glass-keep` row keeps its own
// highlight; otherwise selection is one droplet that travels. Without glass
// (GLASS.enabled off, or gi://Glass failed to import) the content is returned untouched, so its
// existing material CSS is the fallback.

export type GlassSurfaceProps = {
  mode?: GlassMode | Accessor<GlassMode>
  radius?: number // the content's corner radius, logical px (default $radius-lg)
  itemRadius?: number // highlight corner radius (default concentric with radius)
  // CSS class → platter: static nested glass on those widgets (cards, tiles, today), tinted
  // with the content's ink or the accent; their own CSS fill should go under glass
  platters?: Record<string, PlatterKind>
  // CSS class → corner radius (999 = capsule / circle): every widget under the content with one
  // of these classes is its own shape (at most 8 per surface; a match isn't searched further).
  // They're found once, at construction; a hidden one draws nothing. It may be a button (a
  // round toggle): then its own on / hover / press states are its highlights.
  shapes?: Record<string, number>
  rim?: boolean // keep the preset's rim light (surfaces have none by default)
  // shader params for this surface, over the defaults (e.g. { merge: 0 }: shapes never fuse)
  params?: Partial<Record<keyof typeof GLASS.shader, number>>
  // this surface's own adaptive tint: contrast floors, ink flip, how much it may tint or dim
  tintSpec?: TintSpec
  shapeTint?: Record<string, TintSpec> // the same per shape class (`shapes`), over tintSpec
  // Press rule: a surface never squishes or lights up as a whole; only its pressed controls
  // (buttons, tiles, toggles, rows) squish, through their highlights. A press on an empty
  // area does nothing. `pressable` opts in only a surface that is itself one control.
  pressable?: boolean
  // full-screen surfaces: appear at full strength, no lens ramp while opening (glass.ts › snapIn)
  snapIn?: boolean
  class?: string
  children: JSX.Element
}

// mapped surfaces, for `ags request glass-surface …`
export const surfaces = new Set<BarGlass>()

// the first widget with a shape class on each branch under `root`
function findShapes(root: Gtk.Widget, shapes: Record<string, number>) {
  const found: { name: string; widget: Gtk.Widget; radius: number }[] = []
  const walk = (w: Gtk.Widget) => {
    for (let c = w.get_first_child(); c; c = c.get_next_sibling()) {
      if (c instanceof Gtk.Popover) continue
      const widget: Gtk.Widget = c
      const cls = Object.keys(shapes).find((k) => widget.has_css_class(k))
      if (cls) found.push({ name: `${cls}:${found.length}`, widget, radius: shapes[cls] })
      else walk(widget)
    }
  }
  walk(root)
  return found
}
let warned = false

// The same content on a surface that isn't glass: the menu bar's panels, one dark card like its menus
// (bar/status/panel.tsx, _barpanel.scss). It keeps the glass's classes, so the content's white ink rules
// apply; no shader, no judging of ink, and hover and on-states are plain CSS.
export function flatSurface(children: JSX.Element, tiles: string[] = []): Gtk.Widget {
  const content = children as unknown as Gtk.Widget
  const box = new Gtk.Box({ cssClasses: ["glass-surface", "live", "cc-glass"] })
  content.add_css_class("glass-content")
  content.add_css_class("ink-light")
  content.hexpand = true
  for (const s of findShapes(content, Object.fromEntries(tiles.map((c) => [c, 0])))) {
    s.widget.add_css_class("glass-shape")
    s.widget.add_css_class("ink-light")
  }
  box.append(content)
  return box
}

export default function GlassSurface({ mode = "regular", radius = GLASS.surface.radius, itemRadius, platters, shapes, rim = false, params, tintSpec, shapeTint, pressable = false, snapIn = false, class: cls = "", children }: GlassSurfaceProps) {
  const content = children as unknown as Gtk.Widget
  if (!glassAvailable()) return content

  const initial = typeof mode === "string" ? mode : mode.get()
  const connector = app.get_monitors()[0]?.get_connector() ?? ""
  const glass = new BarGlass(connector, {
    mode: initial, radius, itemRadius, platters, pressable, snapIn,
    shaped: !!shapes, switches: typeof mode !== "string", rim, params, tintSpec, shapeTints: shapeTint,
  })
  if (!glass.area) return content

  const overlay = new Gtk.Overlay({ cssClasses: ["glass-surface", "live", ...cls.split(" ").filter(Boolean)] })
  overlay.set_child(glass.area)
  content.add_css_class("glass-content")
  overlay.add_overlay(content)
  overlay.set_measure_overlay(content, true) // the content sizes the surface; the glass fills it
  const probe = new Gtk.Box({ halign: Gtk.Align.START, valign: Gtk.Align.START, canTarget: false })
  probe.append(glass.probe)
  overlay.add_overlay(probe)

  glass.host = overlay // a popover's events never reach its parent window
  if (shapes) {
    const found = findShapes(content, shapes)
    if (found.length > MAX_SHAPES && !warned) {
      warned = true
      console.warn(`glass: ${found.length} shapes on one surface, only ${MAX_SHAPES} are drawn`)
    }
    for (const s of found) {
      s.widget.add_css_class("glass-shape")
      glass.track(s.name, s.widget, s.radius)
    }
  } else glass.track("surface", content)
  // only mapped surfaces are listed: a removed toast must not stay referenced here
  overlay.connect("map", () => surfaces.add(glass))
  overlay.connect("unmap", () => {
    glass.reset()
    surfaces.delete(glass)
  })
  if (typeof mode !== "string") {
    const off = mode.subscribe(() => glass.setMode(mode.get()))
    overlay.connect("destroy", () => off())
  }
  return overlay
}

// ---- debug: `ags request glass-surface demo on|off | stats` ----
// A top-layer test window (no keyboard, no focus, no workspace switch) holding one regular and
// one full surface, for grim captures of the wrapper before any element is converted.
let demo: Gtk.Window | null = null
export function glassSurfaceRequest(args: string[]): string {
  const [cmd, arg] = args
  if (cmd === "demo") {
    if (arg === "off") {
      demo?.destroy()
      demo = null
      return "ok"
    }
    if (demo) return "already on"
    if (!glassAvailable()) return "glass unavailable (regular material)"
    demo = makeDemo()
    return "ok"
  }
  if (cmd === "stats") return JSON.stringify([...surfaces].map((g) => JSON.parse(g.request(["stats"]))))
  // hide|show: the glass layer only, on every mapped surface (what's under it, for captures)
  if (cmd === "hide" || cmd === "show") return [...surfaces].map((g) => g.request([cmd])).join(" ") || "no surfaces"
  return "glass-surface: demo on|off | stats | hide | show"
}

function makeDemo(): Gtk.Window {
  const card = (title: string, mode: GlassMode) => {
    const body = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 8, cssClasses: ["glass-demo"], widthRequest: 300 })
    body.append(new Gtk.Label({ label: title, xalign: 0, cssClasses: ["glass-demo-title"] }))
    const row = new Gtk.Box({ spacing: 8 })
    for (const [label, on] of [["Wi-Fi", true], ["Bluetooth", false], ["Focus", false]] as const) {
      const b = new Gtk.Button({ label, hexpand: true })
      if (on) b.add_css_class("on")
      row.append(b)
    }
    body.append(row)
    body.append(new Gtk.Label({ label: "Hover a button: the highlight is nested glass.", xalign: 0, wrap: true }))
    return GlassSurface({ mode, children: body as unknown as JSX.Element }) as Gtk.Widget
  }
  const box = new Gtk.Box({ spacing: 40 })
  box.append(card("Regular (over windows)", "regular"))
  box.append(card("Full (wallpaper only)", "full"))
  const win = new Astal.Window({
    application: app,
    name: "glass-demo",
    namespace: "glass-demo",
    layer: Astal.Layer.TOP,
    exclusivity: Astal.Exclusivity.IGNORE,
    keymode: Astal.Keymode.NONE,
    anchor: Astal.WindowAnchor.TOP | Astal.WindowAnchor.LEFT,
    marginTop: 300,
    marginLeft: 300,
    cssClasses: ["GlassDemo"],
  })
  win.set_child(box)
  win.present()
  return win
}
