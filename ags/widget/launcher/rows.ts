import { Gdk, Gtk } from "ags/gtk4"
import Pango from "gi://Pango"
import { attachDrag, type Dragged } from "../common/fileDrag"
import { thumb } from "../clipboard/clips"
import { fileIcon } from "./preview"
import { type Item } from "./model"

// Launcher rows and grid cells are built once and rebound: a keystroke sets the few properties that changed and
// never creates or destroys a widget. A row's controllers read the item it holds at that moment.

export type Cell = { item: Item | null; index: number; widget: Gtk.Widget }
export type RowHandlers = {
  click: (row: Cell) => void
  enter: (row: Cell) => void
  dragBegin: (row: Cell) => void
  dragEnd: (row: Cell, dropped: boolean) => void
}

// what a row and a cell have in common: the item they hold, and what the pointer does to it
abstract class Slot implements Cell {
  abstract readonly widget: Gtk.Box
  item: Item | null = null
  index = -1 // in the whole list, across sections
  private selected = false

  protected listen(h: RowHandlers) {
    const click = new Gtk.GestureClick()
    // released, not pressed: a drag claims the press and resets this gesture
    click.connect("released", () => h.click(this))
    this.widget.add_controller(click)
    const hover = new Gtk.EventControllerMotion()
    hover.connect("enter", () => h.enter(this))
    this.widget.add_controller(hover)
    attachDrag(this.widget, () => draggedOf(this.item), {
      begin: () => h.dragBegin(this),
      end: (dropped) => h.dragEnd(this, dropped),
    })
  }

  select(on: boolean) {
    if (on === this.selected) return
    this.selected = on
    toggle(this.widget, "sel", on)
  }

  hide() {
    if (!this.widget.visible) return
    this.widget.visible = false
    this.select(false)
  }
}

const appIdOf = (a: Item) =>
  !a.preview && a.key?.startsWith("app:") && a.key.endsWith(".desktop") ? a.key.slice(4, -8) : null

export function draggedOf(a: Item | null): Dragged {
  if (!a) return null
  if (a.preview) return { path: a.preview }
  const app = appIdOf(a)
  return app ? { app, iconName: a.iconName } : null
}

const toggle = (w: Gtk.Widget, cls: string, on: boolean) => (on ? w.add_css_class(cls) : w.remove_css_class(cls))

// a label that takes the width it's given (its natural width is ~0), so a long name can't widen the card
const textLabel = (cls: string) => {
  const l = new Gtk.Label({ xalign: 0, singleLineMode: true, widthChars: 1, maxWidthChars: 1, ellipsize: Pango.EllipsizeMode.END })
  l.add_css_class(cls)
  return l
}

// the icon: an app's or file's own, or a glyph or symbol in a tile
class Tile {
  readonly box = new Gtk.Box({ valign: Gtk.Align.CENTER, halign: Gtk.Align.CENTER, homogeneous: true, cssClasses: ["lnch-tile"] })
  private image = new Gtk.Image({ pixelSize: 28 })
  private text = new Gtk.Label({ visible: false })
  // an overlay child asks for no size, so the picture keeps to the 32px it's given
  private picture = new Gtk.Picture({ contentFit: Gtk.ContentFit.COVER })
  private thumbBox = new Gtk.Overlay({
    widthRequest: 32, heightRequest: 32, valign: Gtk.Align.CENTER, visible: false, overflow: Gtk.Overflow.HIDDEN, cssClasses: ["lnch-thumb"],
  })
  private shown = "" // what it shows now: "kind:value"
  private kind = ""

  constructor() {
    this.box.append(this.image)
    this.box.append(this.text)
    this.thumbBox.add_overlay(this.picture)
    this.box.append(this.thumbBox)
  }

  set size(px: number) {
    if (this.image.pixelSize !== px) this.image.pixelSize = px
  }

  bind(a: Item) {
    if (a.thumb) {
      const id = a.thumb
      return this.show("thumb", id, () => {
        this.picture.paintable = null
        thumb(id)
          .then((path) => { if (this.shown === `thumb:${id}`) this.picture.paintable = Gdk.Texture.new_from_filename(path) })
          .catch(console.error)
      })
    }
    if (a.glyph || a.symbol) return this.show(a.glyph ? "glyph" : "symbol", (a.glyph ?? a.symbol)!, () => (this.text.label = (a.glyph ?? a.symbol)!))
    if (a.preview) {
      const icon = fileIcon(a.preview, a.dir)
      return this.show("file", icon.to_string() ?? a.preview, () => this.image.set_from_gicon(icon))
    }
    const name = a.iconName ?? "application-x-executable"
    this.show("app", name, () => this.image.set_from_icon_name(name))
  }

  private show(kind: string, value: string, set: () => void) {
    if (this.shown === `${kind}:${value}`) return
    this.shown = `${kind}:${value}`
    set()
    if (kind === this.kind) return
    this.kind = kind
    const isText = kind === "glyph" || kind === "symbol"
    this.image.visible = !isText && kind !== "thumb"
    this.thumbBox.visible = kind === "thumb"
    this.text.visible = isText
    if (isText) this.text.cssClasses = kind === "glyph" ? ["glyph"] : ["icon", "fill", "symbol"]
  }
}

export class Row extends Slot {
  readonly widget = new Gtk.Box({ spacing: 12, cssClasses: ["lnch-row"] })
  private tile = new Tile()
  private name = textLabel("name")
  private desc = textLabel("desc")
  private meter: Gtk.ProgressBar | null = null
  private side: Gtk.Label | null = null
  private toggle: Gtk.Box | null = null
  private look = ""

  constructor(h: RowHandlers) {
    super()
    const text = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, valign: Gtk.Align.CENTER, hexpand: true })
    text.append(this.name)
    text.append(this.desc)
    this.widget.append(this.tile.box)
    this.widget.append(text)
    this.listen(h)
  }

  bind(a: Item, index: number, big: boolean) {
    this.index = index
    this.setLook(big ? "hit" : a.tall || a.preview ? "tall" : "")
    this.item = a
    this.tile.bind(a)
    setText(this.name, a.name)
    setText(this.desc, a.description ?? "")
    this.desc.visible = this.look !== "" && !!a.description
    this.refresh()
    this.widget.visible = true
  }

  // the parts that change while the row is on screen: a level, a switch, a countdown
  refresh() {
    const a = this.item!
    const side = a.level !== undefined ? `${Math.round(a.level * 100)}%` : a.side
    if (a.level !== undefined && !this.meter) {
      this.meter = new Gtk.ProgressBar({ valign: Gtk.Align.CENTER, cssClasses: ["lnch-level"] })
      this.widget.insert_child_after(this.meter, this.name.get_parent())
    }
    if (side && !this.side) {
      this.side = new Gtk.Label({ xalign: 1, cssClasses: ["side"] })
      this.widget.append(this.side)
    }
    if (a.on !== undefined && !this.toggle) {
      this.toggle = new Gtk.Box({ valign: Gtk.Align.CENTER, cssClasses: ["lnch-switch"] })
      this.toggle.append(new Gtk.Box({ cssClasses: ["knob"] }))
      this.widget.append(this.toggle)
    }
    if (this.meter) {
      this.meter.visible = a.level !== undefined
      if (a.level !== undefined) this.meter.fraction = a.level
    }
    if (this.side) {
      this.side.visible = !!side
      // as wide as "100%", so the meters line up
      this.side.widthRequest = a.level !== undefined ? 32 : -1
      if (side) setText(this.side, side)
    }
    if (this.toggle) {
      this.toggle.visible = a.on !== undefined
      toggle(this.toggle, "on", !!a.on)
    }
  }

  private setLook(look: string) {
    if (look === this.look) return
    for (const c of ["hit", "tall"]) toggle(this.widget, c, c === look)
    this.look = look
    this.widget.spacing = look === "hit" ? 14 : 12
    this.tile.size = look === "hit" ? 48 : look ? 32 : 28
  }
}

const setText = (l: Gtk.Label, text: string) => {
  if (l.label !== text) l.label = text
}

// an app in the grid: its icon over its name
export class GridCell extends Slot {
  readonly widget = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 8, cssClasses: ["lnch-cell"] })
  private image = new Gtk.Image({ pixelSize: 48, vexpand: true, valign: Gtk.Align.END })
  private name = new Gtk.Label({
    vexpand: true, valign: Gtk.Align.START, widthChars: 1, maxWidthChars: 1, hexpand: true, ellipsize: Pango.EllipsizeMode.END,
  })

  constructor(h: RowHandlers) {
    super()
    this.widget.append(this.image)
    this.widget.append(this.name)
    this.listen(h)
  }

  bind(a: Item, index: number) {
    this.index = index
    if (this.item !== a) {
      this.image.set_from_icon_name(a.iconName ?? "application-x-executable")
      setText(this.name, a.name)
      this.item = a
    }
    this.widget.visible = true
  }
}

// nothing to list: a symbol over a line or two, never selected
export class Message {
  readonly widget = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, hexpand: true, visible: false, cssClasses: ["lnch-message"] })
  private symbol = new Gtk.Label({ cssClasses: ["icon", "symbol"] })
  private name = new Gtk.Label({ cssClasses: ["name"], ellipsize: Pango.EllipsizeMode.END })
  private desc = new Gtk.Label({ cssClasses: ["desc"], ellipsize: Pango.EllipsizeMode.END })
  constructor() {
    for (const l of [this.symbol, this.name, this.desc]) this.widget.append(l)
  }
  show(symbol: string, name: string, desc: string) {
    setText(this.symbol, symbol)
    setText(this.name, name)
    setText(this.desc, desc)
    this.widget.visible = true
  }
  hide() {
    this.widget.visible = false
  }
}
