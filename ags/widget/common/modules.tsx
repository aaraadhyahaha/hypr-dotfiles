import { Gtk } from "ags/gtk4"
import { Accessor, onCleanup } from "ags"
import Gsk from "gi://Gsk"
import { flatSurface } from "./GlassSurface"
import { CELL, GAP } from "../bar/quicksettings/cc"
import { arcPath, canvas, fill, circle, shade, stroke, type Paint } from "../desktop/widgets/draw"
import Icon from "./Icon"
import { clamp01 } from "../../service/values"

// The module kit (core.modules): what the menu bar's panels are built from. Modules sit on one grid
// (CELL px squares, GAP apart), straight on the menus' card. Styles: _quicksettings.scss.

type Val<T> = T | Accessor<T>

// px across `n` cells
export const cells = (n: number) => CELL * n + GAP * (n - 1)

// `$` of a widget that wears `cls` while its state is on. The glass adds its own classes (ink-*,
// hl-ink-*) to shapes and buttons, and a reactive `class` would replace them all.
export const onClass = (on?: Accessor<boolean>, cls = "on") => (self: Gtk.Widget) => {
  if (!on) return
  const sync = () => (on.get() ? self.add_css_class(cls) : self.remove_css_class(cls))
  sync()
  onCleanup(on.subscribe(sync))
}

// a capsule that is one button: a glyph in its disc, a title, and a faint hint at its end (a key)
export function Action({ icon, title, hint, width = 2, visible = true, onClick }: {
  icon: Val<string>
  title: Val<string>
  hint?: string
  width?: number // cells
  visible?: Val<boolean>
  onClick: () => void
}) {
  return (
    <button class="cc-mod cc-capsule cc-action" visible={visible} widthRequest={cells(width)} heightRequest={CELL} onClicked={onClick}>
      <box spacing={10}>
        <box class="cc-disc cc-fill" valign={Gtk.Align.CENTER}>
          <Icon name={icon} fill class="cc-action-glyph" />
        </box>
        <label class="cc-title" xalign={0} hexpand label={title} />
        {hint ? <label class="cc-sub cc-hint" label={hint} /> : <box visible={false} />}
      </box>
    </button>
  )
}

// a progress ring in the ink around it. `mark` puts a dot on the track (a limit).
// Redrawn when `on` changes, not per frame: readings change about once a second.
export function Ring({ size, line, frac, on, mark }: {
  size: number
  line: number
  frac: () => number
  on: Accessor<unknown>
  mark?: () => number | null
}) {
  const paint: Paint = (s, w, h, c) => {
    const r = Math.min(w, h) / 2 - line
    const start = -Math.PI / 2
    const f = clamp01(frac())
    s.append_stroke(arcPath(w / 2, h / 2, r, 0, 2 * Math.PI), stroke(line), shade(c, 0.18))
    if (f > 0)
      s.append_stroke(arcPath(w / 2, h / 2, r, start, start + 2 * Math.PI * f), stroke(line, Gsk.LineCap.ROUND), shade(c, c.alpha))
    const m = mark?.() ?? null
    if (m !== null && m > f) {
      const a = start + 2 * Math.PI * m
      fill(s, circle(w / 2 + r * Math.cos(a), h / 2 + r * Math.sin(a), line / 2), shade(c, c.alpha))
    }
  }
  const self = canvas("", paint, {
    contentWidth: size,
    contentHeight: size,
    hexpand: false,
    vexpand: false,
    halign: Gtk.Align.CENTER,
    valign: Gtk.Align.CENTER,
  })
  onCleanup(on.subscribe(() => self.queue_draw()))
  return self
}

// modules on the menu bar's own card (bar/status/panel.tsx)
export const FlatModules = ({ class: cls, children }: { class: string; children: JSX.Element | JSX.Element[] }) => (
  <box class={`bloom large cc cc-live ${cls}`}>
    {flatSurface(<box orientation={Gtk.Orientation.VERTICAL}>{children}</box>, ["cc-card", "cc-capsule"])}
  </box>
)
