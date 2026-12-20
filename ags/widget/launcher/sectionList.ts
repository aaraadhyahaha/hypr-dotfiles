import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { GridCell, Row, type RowHandlers } from "./rows"
import { linesOf, moveLine, type Section } from "./searchModel"
import { type Item } from "./model"

// The results: sections of rows or of grid cells, one selection across all of them. Every widget
// is reused, so a whole new set of results lands in one frame.

export const COLS = 6
const EDGE = 8 // the list's padding: what stays visible around a row scrolled to

export type ListHandlers = RowHandlers & { more: (mode: string) => void }

class SectionView {
  readonly widget = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, visible: false })
  private head = new Gtk.Box({ cssClasses: ["lnch-head"] })
  private title = new Gtk.Label({ xalign: 0, hexpand: true })
  private more = new Gtk.Button({ focusable: false, focusOnClick: false, valign: Gtk.Align.CENTER, cssClasses: ["lnch-more"] })
  private moreText = new Gtk.Label()
  private moreKey = new Gtk.Label({ cssClasses: ["lnch-key"] })
  private rowBox = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL })
  private grid = new Gtk.Grid({ columnHomogeneous: true, visible: false })
  private rows: Row[] = []
  private cells: GridCell[] = []
  private nRows = 0
  private nCells = 0
  private mode = ""

  constructor(private h: ListHandlers) {
    const inner = new Gtk.Box({ spacing: 8 })
    inner.append(this.moreText)
    inner.append(this.moreKey)
    this.more.set_child(inner)
    this.more.connect("clicked", () => h.more(this.mode))
    this.head.append(this.title)
    this.head.append(this.more)
    for (const w of [this.head, this.rowBox, this.grid]) this.widget.append(w)
  }

  // the slots showing `s`, whose first item is number `from` of the whole list
  bind(s: Section<Item>, from: number, keyOf: (mode: string) => string): (Row | GridCell)[] {
    this.head.visible = !!s.head
    if (s.head) this.title.label = s.head
    this.more.visible = !!s.more && s.more > 0
    if (s.more && s.more > 0 && s.mode) {
      this.mode = s.mode
      this.moreText.label = `Show ${s.more} more`
      this.moreKey.label = keyOf(s.mode)
    }
    const rows = s.grid ? [] : s.items
    const cells = s.grid ? s.items : []
    this.reserve(rows.length, cells.length)
    rows.forEach((a, i) => this.rows[i].bind(a, from + i, !!s.big))
    cells.forEach((a, i) => this.cells[i].bind(a, from + i))
    for (let i = rows.length; i < this.nRows; i++) this.rows[i].hide()
    for (let i = cells.length; i < this.nCells; i++) this.cells[i].hide()
    this.nRows = rows.length
    this.nCells = cells.length
    this.rowBox.visible = !s.grid
    this.grid.visible = !!s.grid
    this.widget.visible = true
    return s.grid ? this.cells.slice(0, cells.length) : this.rows.slice(0, rows.length)
  }

  reserve(rows: number, cells: number) {
    while (this.rows.length < rows) {
      const r = new Row(this.h)
      r.widget.visible = false
      this.rows.push(r)
      this.rowBox.append(r.widget)
    }
    while (this.cells.length < cells) {
      const c = new GridCell(this.h)
      c.widget.visible = false
      this.grid.attach(c.widget, this.cells.length % COLS, Math.floor(this.cells.length / COLS), 1, 1)
      this.cells.push(c)
    }
  }

  hide() {
    this.widget.visible = false
  }
}

export class SectionList {
  readonly widget: Gtk.ScrolledWindow
  private box = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, cssClasses: ["lnch-list"] })
  private views: SectionView[] = []
  private slots: (Row | GridCell)[] = []
  private lines: number[] = []
  items: Item[] = []
  sel = -1

  // `keyOf`: the shortcut of a mode, for "Show N more"
  constructor(private h: ListHandlers, private keyOf: (mode: string) => string, maxHeight: number) {
    this.widget = new Gtk.ScrolledWindow({
      hscrollbarPolicy: Gtk.PolicyType.NEVER,
      vscrollbarPolicy: Gtk.PolicyType.EXTERNAL, // scrolls, without a bar
      propagateNaturalHeight: true,
      maxContentHeight: maxHeight,
    })
    this.widget.set_child(this.box)
  }

  get selected(): Item | undefined {
    return this.items[this.sel]
  }
  // ← and → move between cells
  get inGrid() {
    return this.slots[this.sel] instanceof GridCell
  }

  bind(sections: Section<Item>[], keepScroll = false) {
    this.slots[this.sel]?.select(false)
    this.slots = []
    sections.forEach((s, i) => this.slots.push(...this.view(i).bind(s, this.slots.length, this.keyOf)))
    for (let i = sections.length; i < this.views.length; i++) this.views[i].hide()
    this.items = sections.flatMap((s) => s.items)
    this.lines = linesOf(sections, COLS)
    this.sel = -1
    if (!keepScroll) this.widget.vadjustment.value = 0
  }

  // builds widgets ahead of the first search, while the shell is idle
  reserve(sections: number, rows: number, cells: number) {
    for (let i = 0; i < sections; i++) this.view(i).reserve(rows, i === 1 ? cells : 0)
  }

  select(i: number) {
    this.slots[this.sel]?.select(false)
    this.sel = i >= 0 && i < this.items.length ? i : -1
    this.slots[this.sel]?.select(true)
  }

  move(by: 1 | -1) {
    this.select(moveLine(this.lines, this.sel, by))
    this.reveal()
  }

  // to the cell beside it
  step(by: 1 | -1) {
    this.select(Math.max(0, Math.min(this.items.length - 1, this.sel + by)))
    this.reveal()
  }

  refresh(i: number) {
    const s = this.slots[i]
    if (s instanceof Row) s.refresh()
  }

  // scrolls just enough to show the selected row
  reveal() {
    const w = this.slots[this.sel]?.widget
    if (!w) return
    const adj = this.widget.vadjustment
    if (this.sel === 0) {
      adj.value = 0
      return
    }
    const [ok, b] = w.compute_bounds(this.box)
    if (!ok) return
    const y = b.get_y()
    if (y - EDGE < adj.value) adj.value = y - EDGE
    else if (y + b.get_height() + EDGE > adj.value + adj.pageSize) adj.value = y + b.get_height() + EDGE - adj.pageSize
  }

  // the same after new results, once they have been laid out
  revealLater() {
    GLib.idle_add(GLib.PRIORITY_DEFAULT, () => (this.reveal(), GLib.SOURCE_REMOVE))
  }

  private view(i: number): SectionView {
    if (!this.views[i]) {
      this.views[i] = new SectionView(this.h)
      this.box.append(this.views[i].widget)
    }
    return this.views[i]
  }
}
