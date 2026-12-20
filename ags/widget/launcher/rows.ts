import { Gtk } from "ags/gtk4"
import Pango from "gi://Pango"
import { attachDrag, type Dragged } from "../common/fileDrag"
import { fileIcon } from "./preview"
import { type Item } from "./model"

// Launcher rows are built once and rebound: a keystroke sets the few properties that changed and
// never creates or destroys a widget. A row's controllers read the item it holds at that moment.

export type RowHandlers = {
  click: (row: Row) => void
  enter: (row: Row) => void
  dragBegin: (row: Row) => void
  dragEnd: (row: Row, dropped: boolean) => void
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
  private image = new Gtk.Image({ pixelSize: 32 })
  private text = new Gtk.Label({ visible: false })
  private shown = "" // what it shows now: "kind:value"
  private kind = ""

  constructor() {
    this.box.append(this.image)
    this.box.append(this.text)
  }

  bind(a: Item) {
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
    this.image.visible = !isText
    this.text.visible = isText
    if (isText) this.text.cssClasses = kind === "glyph" ? ["glyph"] : ["icon", "fill", "symbol"]
    // app and file icons carry their own shape: no frame
    toggle(this.box, "bare", !isText)
  }
}

export class Row {
  readonly widget = new Gtk.Box({ spacing: 12, cssClasses: ["lnch-row"] })
  item: Item | null = null
  private tile = new Tile()
  private name = textLabel("name")
  private desc = textLabel("desc")
  private meter: Gtk.ProgressBar | null = null
  private selected = false

  constructor(readonly index: number, h: RowHandlers) {
    const text = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, valign: Gtk.Align.CENTER, hexpand: true })
    text.append(this.name)
    text.append(this.desc)
    this.widget.append(this.tile.box)
    this.widget.append(text)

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

  bind(a: Item) {
    const was = this.item
    this.item = a
    this.tile.bind(a)
    if (was?.name !== a.name) this.name.label = a.name
    if (was?.description !== a.description || !was) {
      this.desc.label = a.description ?? ""
      this.desc.visible = !!a.description
    }
    // the middle of a folder path is the part worth losing
    if (!was?.preview !== !a.preview) this.desc.ellipsize = a.preview ? Pango.EllipsizeMode.MIDDLE : Pango.EllipsizeMode.END
    if (was?.level !== a.level) this.setLevel(a.level)
    if (!this.widget.visible) this.widget.visible = true
  }

  private setLevel(level: number | undefined) {
    if (level !== undefined && !this.meter) {
      this.meter = new Gtk.ProgressBar({ valign: Gtk.Align.CENTER, cssClasses: ["lnch-level"] })
      this.widget.append(this.meter)
    }
    if (!this.meter) return
    this.meter.visible = level !== undefined
    if (level !== undefined) this.meter.fraction = level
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

// grows to the most rows ever shown, then only rebinds
export class RowPool {
  readonly rows: Row[] = []
  shown = 0
  constructor(private box: Gtk.Box, private handlers: RowHandlers) {}

  bind(items: Item[]) {
    items.forEach((a, i) => this.row(i).bind(a))
    for (let i = items.length; i < this.shown; i++) this.rows[i].hide()
    this.shown = items.length
  }

  private row(i: number): Row {
    if (!this.rows[i]) {
      this.rows[i] = new Row(i, this.handlers)
      this.box.append(this.rows[i].widget)
    }
    return this.rows[i]
  }
}

// nothing to list: a symbol over a line or two, never selected
export class Message {
  readonly widget = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 4, visible: false, cssClasses: ["lnch-message"] })
  private symbol = new Gtk.Label({ cssClasses: ["icon", "symbol"] })
  private name = new Gtk.Label({ cssClasses: ["name"], ellipsize: Pango.EllipsizeMode.END, maxWidthChars: 48 })
  private desc = new Gtk.Label({ cssClasses: ["desc"] })
  constructor() {
    for (const l of [this.symbol, this.name, this.desc]) this.widget.append(l)
  }
  show(symbol: string, name: string, desc = "") {
    this.symbol.label = symbol
    this.name.label = name
    this.desc.label = desc
    this.desc.visible = !!desc
    this.widget.visible = true
  }
  hide() {
    this.widget.visible = false
  }
}
