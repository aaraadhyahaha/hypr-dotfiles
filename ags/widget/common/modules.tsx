import { Gtk } from "ags/gtk4"
import { Accessor, createState, onCleanup } from "ags"
import Gsk from "gi://Gsk"
import Pango from "gi://Pango"
import { Motion } from "./motion"
import { bloomEnter, bloomFrame } from "./bloom"
import GlassSurface, { flatSurface } from "./GlassSurface"
import { enterWhenInked, warmGlass, FLOOR, LARGE_FLOOR, MODULE_PARAMS } from "./glassPopover"
import { glassAvailable } from "../bar/glass/lib"
import type { GlassMode } from "../bar/glass/glass"
import { CARD_RADIUS, CELL, GAP, glassModeUnder } from "../bar/quicksettings/cc"
import { arcPath, canvas, fill, circle, shade, stroke, type Paint } from "../desktop/widgets/draw"
import Icon from "./Icon"

// The module kit (core.modules): what the Control Center and every glass popover are built from.
// Modules sit on one grid (CELL px squares, GAP apart); a class makes each its own glass shape:
// `cc-card` (radius 24), `cc-capsule` and `cc-round` (fully round). Styles: _quicksettings.scss.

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

// a two-cell capsule: the round well toggles; the text beside it opens the panel, or toggles too
export function Capsule({ icon, title, sub, on, visible = true, onToggle, onOpen }: {
  icon: Val<string>
  title: string
  sub?: Accessor<string>
  on: Accessor<boolean>
  visible?: boolean
  onToggle: () => void
  onOpen?: () => void
}) {
  return (
    <box class="cc-mod cc-capsule" visible={visible} widthRequest={cells(2)} heightRequest={CELL} $={onClass(on)}>
      <button class="cc-well" valign={Gtk.Align.CENTER} tooltipText={title} onClicked={onToggle} $={onClass(on)}>
        <Icon name={icon} fill />
      </button>
      <button class="cc-capsule-text" hexpand onClicked={() => (onOpen ?? onToggle)()}>
        <box>
          <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} hexpand>
            <label class="cc-title" xalign={0} wrap={!sub} lines={2} maxWidthChars={9} label={title} />
            {sub && (
              <label
                class="cc-sub"
                xalign={0}
                maxWidthChars={10}
                ellipsize={Pango.EllipsizeMode.END}
                label={sub}
              />
            )}
          </box>
          {onOpen && <Icon name="chevron_right" class="cc-chevron" />}
        </box>
      </button>
    </box>
  )
}

// a one-cell round control: a toggle when it has `on`, otherwise an action. `value` is a short
// reading under the glyph, for a control that steps through values; `caption` a fixed short name there.
export function Round({ icon, label, value, caption, on, sensitive = true, onClick }: {
  icon: Val<string>
  label: Val<string>
  value?: Accessor<string>
  caption?: string
  on?: Accessor<boolean>
  sensitive?: Val<boolean>
  onClick: () => void
}) {
  return (
    <button
      class={value || caption ? "cc-mod cc-round valued" : "cc-mod cc-round"}
      $={onClass(on)}
      widthRequest={CELL}
      heightRequest={CELL}
      sensitive={sensitive}
      tooltipText={label}
      onClicked={onClick}
    >
      {value || caption ? (
        <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER}>
          <Icon name={icon} fill />
          <label class="cc-sub" label={value ?? caption!} />
        </box>
      ) : (
        <Icon name={icon} fill />
      )}
    </button>
  )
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

// a capsule of equal segments, glyph over name; the picked one is the white highlight
export function Segments<T extends string>({ items, value, width, onPick }: {
  items: { id: T; icon: string; label: string }[]
  value: Accessor<T>
  width: number // cells
  onPick: (id: T) => void
}) {
  return (
    <box class="cc-mod cc-capsule" widthRequest={cells(width)} heightRequest={CELL} homogeneous>
      {items.map((it) => (
        <button class="cc-seg" valign={Gtk.Align.CENTER} onClicked={() => onPick(it.id)} $={onClass(value.as((v) => v === it.id))}>
          <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER}>
            <Icon name={it.icon} fill />
            <label label={it.label} />
          </box>
        </button>
      ))}
    </box>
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
    const f = Math.max(0, Math.min(1, frac()))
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

// ring and glyph · name over a reading: the ring is a capsule's read-only well
export function Gauge({ icon, title, sub, frac, on, hot, width = 2, visible = true, children }: {
  icon: string
  title: Val<string>
  sub: Accessor<string>
  frac: () => number
  on: Accessor<unknown>
  hot?: Accessor<boolean>
  width?: number // cells
  visible?: Val<boolean>
  children?: JSX.Element
}) {
  return (
    <box class="cc-mod cc-capsule cc-gauge" visible={visible} widthRequest={cells(width)} heightRequest={CELL} spacing={8}>
      <overlay valign={Gtk.Align.CENTER} $={onClass(hot, "cc-alert")}>
        <Ring size={48} line={4} frac={frac} on={on} />
        <label $type="overlay" class="icon fill" halign={Gtk.Align.CENTER} valign={Gtk.Align.CENTER} label={icon} />
      </overlay>
      <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} hexpand>
        <label class="cc-title" xalign={0} label={title} />
        <label class="cc-sub" xalign={0} label={sub} />
      </box>
      {children ?? <box visible={false} />}
    </box>
  )
}

const SHAPES = { "cc-card": CARD_RADIUS, "cc-capsule": 999, "cc-round": 999 }
const SHAPE_FLOOR = { "cc-card": LARGE_FLOOR }

// the glass around a set of modules. At most 8 of them, all there at construction (they may hide).
export function ModuleGlass({ mode, children }: { mode: Val<GlassMode>; children: JSX.Element }) {
  return (
    <GlassSurface
      mode={mode}
      shapes={SHAPES}
      shapeTint={SHAPE_FLOOR}
      radius={CARD_RADIUS}
      itemRadius={999}
      rim
      params={MODULE_PARAMS}
      tintSpec={FLOOR}
      snapIn
      class="cc-glass"
    >
      {children}
    </GlassSurface>
  )
}

// the class of the box around a ModuleGlass
export const moduleClass = (cls: string) => `bloom large cc ${glassAvailable() ? "cc-live " : ""}${cls}`

// modules on the menu bar's own card instead of in glass of their own (bar/status/panel.tsx)
export const FlatModules = ({ class: cls, children }: { class: string; children: JSX.Element | JSX.Element[] }) => (
  <box class={`bloom large cc cc-live ${cls}`}>
    {flatSurface(<box orientation={Gtk.Orientation.VERTICAL}>{children}</box>, SHAPES)}
  </box>
)

// `width` cells of modules in their glass: what a popover (below) shows
export function ModuleBody({ class: cls, width = 4, mode, children }: {
  class: string
  width?: number // cells
  mode: Val<GlassMode>
  children: JSX.Element | JSX.Element[]
}) {
  return (
    <box class={moduleClass(cls)}>
      <ModuleGlass mode={mode}>
        <box orientation={Gtk.Orientation.VERTICAL} spacing={GAP} widthRequest={cells(width)}>
          {children}
        </box>
      </ModuleGlass>
    </box>
  )
}

// A popover of modules under a bar item, `width` cells wide: glass mode, entrance and shader
// warm-up, or one solid Bloom panel without glass. `height` is roughly how far down it reaches,
// to ask what is under it.
export function ModulePopover({ class: cls, width = 4, height, onVisible, setup, children }: {
  class: string
  width?: number // cells
  height: number
  onVisible?: (visible: boolean) => void
  setup?: (pop: Gtk.Popover) => void
  children: JSX.Element | JSX.Element[]
}) {
  const [mode, setMode] = createState<GlassMode>("regular")
  const w = cells(width)
  let motion: Motion

  // where it will sit (centred on its bar item, kept on screen)
  const column = (pop: Gtk.Popover) => {
    const item = pop.get_parent()
    const root = item?.get_root() as Gtk.Widget | null
    const [ok, at] = item && root ? item.compute_bounds(root) : [false, null]
    if (!ok || !at || !root) return undefined
    const centre = at.get_x() + at.get_width() / 2
    return { right: Math.max(0, root.get_width() - centre - w / 2), w, h: height }
  }

  return (
    <popover
      class="bloom-pop"
      hasArrow={false}
      $={(self: Gtk.Popover) => {
        setup?.(self)
        if (onVisible) self.connect("notify::visible", () => onVisible(self.visible))
        if (glassAvailable()) {
          bloomFrame(self, motion)
          // runs before the first frame is drawn
          self.connect("show", () => setMode(glassModeUnder(column(self))))
          enterWhenInked(self, motion)
          warmGlass(self)
        } else bloomEnter(self, motion, "top")
      }}
    >
      <Motion origin="top" $={(self) => (motion = self)}>
        <ModuleBody class={cls} width={width} mode={mode}>
          {children}
        </ModuleBody>
      </Motion>
    </popover>
  )
}
