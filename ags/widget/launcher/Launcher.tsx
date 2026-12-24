import app from "ags/gtk4/app"
import { Astal, Gtk, Gdk } from "ags/gtk4"
import { execAsync } from "ags/process"
import { timeout } from "ags/time"
import GLib from "gi://GLib"
import { surfaceTop } from "../common/surface"
import { appDrop, dropTaken } from "../dock/dropModel.ts"
import { glassModeUnder } from "../bar/quicksettings/cc"
import { fileIndex, indexFiles } from "../files/fileList.ts"
import { clipPreview, loadClips } from "../clipboard/clips"
import { refreshActions } from "./actions"
import { cleanCalc, footerActions, qalcExpr, takeMode, type Item, type Mode } from "./model"
import { addRecent, loadPreview, PreviewPane } from "./preview"
import { Message } from "./rows"
import { completion, firstSel, keepSel } from "./searchModel"
import { COLS, SectionList, type ListHandlers } from "./sectionList"
import { calcItem, copy, emptyText, forgetRows, idOf, pastSearches, resultsFor, sumFor, warmSources, watchApps } from "./sources"
import { picked, searched } from "./store"

// The launcher window: the field, its modes and the keys. It opens and changes in one frame:
// no slide, no fade, nothing inside it animates (PRINCIPLES.md › Precedents).
// What a mode lists is in sources.ts, how it's drawn in sectionList.ts and rows.ts.

const WIDTH = 540
const FIELD_H = 50
const LIST_H = 336
const FOOT_H = 30
// the window is always this tall and the panel grows inside it: resizing a layer surface takes a
// round trip to the compositor, and the panel would trail its own content by a frame
const WINDOW_H = FIELD_H + 1 + LIST_H + 1 + FOOT_H

// the modes with a button, in Ctrl+number order
const MODES: [Mode, string, string][] = [
  ["apps", "apps", "Apps"],
  ["files", "draft", "Files"],
  ["actions", "bolt", "Actions"],
  ["clips", "content_paste", "Clipboard"],
]
// the modes with a preview beside the list
const PREVIEWED: Mode[] = ["files", "pdfs", "clips"]
const HINT: Record<Mode, string> = {
  all: "Search",
  apps: "Search apps",
  files: "Search files",
  pdfs: "Search PDFs",
  actions: "Search actions",
  clips: "Search clipboard",
  calc: "Calculate or convert",
  emoji: "Search emoji",
  shell: "Run a command",
}
// modes reached by typing a character show it where the search icon is
const TYPED: Partial<Record<Mode, string>> = { calc: "=", emoji: ":", shell: ">", pdfs: "," }
const keyOf = (mode: string) => `Ctrl ${MODES.findIndex((m) => m[0] === mode) + 1}`

let toggleFn = (_prefill?: string) => {}
let toggleModeFn = (_mode: Mode) => {}
export const toggleLauncher = (prefill?: string) => toggleFn(prefill)
/** the shortcuts that open one mode: closes the launcher if it already shows that mode */
export const toggleLauncherMode = (mode: Mode) => toggleModeFn(mode)

export default function Launcher() {
  let win: Astal.Window
  let away: Astal.Window
  let panel: Gtk.Box
  let entry: Gtk.Entry
  let ghost: Gtk.Label
  let lead: Gtk.Label
  let body: Gtk.Box
  let foot: Gtk.Box
  const buttons = new Map<Mode, Gtk.Button>()
  const message = new Message()
  const pane = new PreviewPane()

  let mode: Mode = "all"
  let past = false // the list shows past searches (↑ in an empty field)
  let moved = false // the user chose a row: late results keep it
  let quiet = false // the code is rewriting the field: its notify is not typing
  // the pointer only selects once it has really moved: rows appearing under it don't count
  let armed = false
  let last: [number, number] | null = null
  let enterHeld = false

  // ---- results ----

  // a sum qalc is working out, or the last one it answered
  let sum: { q: string; item: Item } | null = null
  let calcTimer: ReturnType<typeof timeout> | null = null
  let asked = 0

  const sumRow = (q: string): Item | null => {
    calcTimer?.cancel()
    calcTimer = null
    asked++
    const want = sumFor(mode, q)
    if (!want) return (sum = null)
    if (want.now !== null) sum = { q, item: calcItem(q, want.now) }
    else if (sum?.q !== q) {
      // the row is there from the first keystroke, so the answer moves nothing when it lands
      sum = { q, item: { ...calcItem(q, sum?.item.name ?? "…"), launch: undefined, alt: undefined } }
      const my = asked
      calcTimer = timeout(40, () => {
        execAsync(["qalc", "-t", qalcExpr(q)]).catch(() => "").then((out) => {
          if (my !== asked) return
          const r = cleanCalc(q, out)
          sum = { q, item: calcItem(q, r ?? "") }
          fill(r ? sum.item : null, true)
        })
      })
    }
    return sum!.item
  }

  const query = () => entry.text.trim()
  const search = () => {
    moved = past = false
    fill(sumRow(query()))
  }

  // results waiting for a drag to end: the row being dragged must keep its item
  let dragging = false
  let held: (() => void) | null = null

  // `late`: the query is the same, so the row the user is on and the scroll position stay
  const fill = (sumItem: Item | null, late = false) => {
    if (dragging) {
      held = () => fill(sumItem, late)
      return
    }
    const q = query()
    const was = { id: idOf(list.selected), at: list.sel }
    const sections = past ? pastSearches((text) => go("all", text)) : resultsFor(mode, q, sumItem, refill)
    const two = PREVIEWED.includes(mode)
    list.bind(sections, late)
    armed = armed && late

    const n = list.items.length
    const note = n ? null : emptyText(mode, q)
    body.visible = n > 0 || !!note
    foot.visible = n > 0
    list.widget.visible = n > 0
    list.widget.widthRequest = two ? 280 : -1
    list.widget.hexpand = !two
    list.widget.minContentHeight = two ? LIST_H : -1
    pane.widget.visible = two && n > 0
    if (note) message.show(...note)
    else message.hide()

    select(keepSel(list.items.map((i) => idOf(i)!), was, late && moved, firstSel(list.items[0], q)))
    if (late && moved) list.revealLater()
    const rest = mode === "all" ? completion(entry.text, sumItem ? undefined : list.items[0]?.name) : ""
    ghost.label = rest ? `<span alpha="1">${GLib.markup_escape_text(entry.text, -1)}</span>${GLib.markup_escape_text(rest, -1)}` : ""
  }

  // the same query again, because what it found has changed
  const refill = () => fill(sum?.item ?? null, true)

  // ---- selection ----

  const keys = Array.from({ length: 4 }, () => {
    const box = new Gtk.Box({ spacing: 6, visible: false, valign: Gtk.Align.CENTER })
    const name = new Gtk.Label()
    const cap = new Gtk.Label({ cssClasses: ["lnch-key"] })
    box.append(name)
    box.append(cap)
    return { box, name, cap }
  })
  // the selected row's keys, ↵ at the right end
  const showKeys = (a?: Item) => {
    const acts = footerActions(a)
    keys.forEach(({ box, name, cap }, i) => {
      const act = acts[keys.length - 1 - i]
      box.visible = !!act
      if (!act) return
      name.label = act.label
      cap.label = act.keys
    })
  }

  const scale = () => win.get_surface()?.get_scale() ?? 1
  const onSelect = () => {
    const a = list.selected
    showKeys(a)
    if (!pane.widget.visible) pane.clear()
    else if (a?.preview) {
      const path = a.preview
      pane.show(path, (cancel) => loadPreview(path, scale(), cancel))
    } else if (a?.key) {
      const key = a.key
      pane.show(key, (cancel) => clipPreview(key, scale(), cancel))
    }
  }
  const select = (i: number) => {
    list.select(i)
    onSelect()
  }
  const move = (go: () => void) => {
    if (!list.items.length) return
    moved = true
    armed = false
    go()
    onSelect()
  }

  // ---- acting ----

  const launch = (a: Item | undefined, how: "launch" | "alt" | "extra" = "launch") => {
    const fn = a?.[how]
    if (!a || !fn) return
    if (how === "launch" && a.confirm && !a.confirm()) {
      list.refresh(list.sel)
      onSelect()
      return
    }
    // clipboard text and commands are never remembered, nor what was typed to find them
    if (!past && !a.key?.startsWith("clip:")) {
      const q = mode === "all" ? query() : ""
      picked(q, idOf(a)!, a.key)
      if (q) searched(q)
    }
    if (!a.stay) close()
    fn()
    if (a.stay && !past) {
      list.refresh(list.sel)
      onSelect()
    }
  }

  const setMode = (m: Mode) => {
    mode = m
    for (const [name, b] of buttons) (name === m ? b.add_css_class("on") : b.remove_css_class("on"))
    entry.placeholderText = HINT[m]
    const typed = TYPED[m]
    lead.label = typed ?? MODES.find((x) => x[0] === m)?.[1] ?? "search"
    lead.cssClasses = typed ? ["lnch-lead", "typed"] : ["lnch-lead", "icon"]
  }

  const go = (m: Mode, text = entry.text) => {
    setMode(m)
    quiet = true
    if (entry.text !== text) entry.set_text(text)
    quiet = false
    entry.set_position(-1)
    search()
  }

  const onText = () => {
    if (quiet) return
    const took = mode === "all" ? takeMode(entry.text) : null
    if (took) go(took.mode, took.rest)
    else search()
  }

  const handlers: ListHandlers = {
    more: (m) => go(m as Mode),
    click: (row) => launch(row.item ?? undefined),
    enter: (row) => {
      if (!armed || dragging || row.index === list.sel) return
      moved = true
      select(row.index)
    },
    dragBegin: () => {
      taken = appDrop.n
      dragging = true
      close()
    },
    dragEnd: (row, dropped) => {
      const a = row.item
      dragging = false
      const later = held
      held = null
      later?.()
      // the dock says whether it took an app (the drag's own cancel flag is unreliable there)
      if (a?.preview ? dropped : dropTaken(taken)) {
        if (a?.preview) addRecent(a.preview) // a dropped file counts as used, like opening it
        return
      }
      // cancelled: the card comes back as it was, query, mode and row
      show()
    },
  }
  let taken = 0 // the dock's app-drop count when this drag began
  const list = new SectionList(handlers, keyOf, LIST_H)

  // ---- opening ----

  let settle: ReturnType<typeof timeout> | null = null
  let clock: ReturnType<typeof setInterval> | null = null // countdowns, while open

  const show = () => {
    armed = enterHeld = false
    last = null
    // clear over the wallpaper, darker over windows, where names would drown (PRINCIPLES.md › Precedents)
    const w = app.get_monitors()[0]?.get_geometry().width ?? 1280
    const under = glassModeUnder({ right: (w - WIDTH) / 2, w: WIDTH, h: WINDOW_H + surfaceTop() })
    if (under === "regular") panel.add_css_class("over-windows")
    else panel.remove_css_class("over-windows")
    // focused before it maps: a window that maps with nothing focused picks the field itself, and
    // selects the text in it
    entry.grab_focus_without_selecting()
    win.visible = true
  }

  const open = (m: Mode, text = "") => {
    sum = null
    go(m, text)
    show()
    // what the first frame doesn't need: spawning a process blocks for ~3ms each
    settle?.cancel()
    settle = timeout(120, () => {
      settle = null
      away.visible = true
      refreshActions()
      // what's on screen stays, unless it was waiting for a first list
      const waiting = fileIndex().size === 0
      indexFiles().then(() => { if (waiting && win.visible) search() })
      loadClips().then((changed) => {
        if (changed && win.visible && !past && (mode === "clips" || (mode === "all" && query()))) refill()
      })
    })
    clock ??= setInterval(() => {
      list.items.forEach((a, i) => {
        if (!a.live) return
        a.live()
        list.refresh(i)
      })
    }, 1000)
  }

  const close = () => {
    settle?.cancel()
    settle = null
    if (clock !== null) clearInterval(clock)
    clock = null
    win.visible = false
    away.visible = false
    if (dragging) return
    calcTimer?.cancel()
    asked++
    forgetRows()
  }

  toggleFn = (prefill = "") => {
    if (win.visible) return close()
    const took = takeMode(prefill)
    open(took?.mode ?? "all", took?.rest ?? prefill)
  }
  toggleModeFn = (m) => {
    if (!win.visible) open(m)
    else if (mode === m) close()
    else go(m) // the query is kept, as with Ctrl+number
  }

  watchApps(() => win?.visible && refill())
  refreshActions()
  // ready before the first open: its widgets, recent files and icons
  GLib.idle_add(GLib.PRIORITY_LOW, () => {
    warmSources()
    loadClips()
    list.reserve(5, 4, 60)
    return GLib.SOURCE_REMOVE
  })

  const onKey = (keyval: number, state: Gdk.ModifierType): boolean => {
    const ctrl = !!(state & Gdk.ModifierType.CONTROL_MASK)
    const shift = !!(state & Gdk.ModifierType.SHIFT_MASK)
    const alt = !!(state & Gdk.ModifierType.ALT_MASK)
    const a = list.selected
    switch (keyval) {
      case Gdk.KEY_Escape:
        close()
        return true
      case Gdk.KEY_Down:
        move(() => list.move(1))
        return true
      case Gdk.KEY_Up:
        if (mode === "all" && !entry.text && !past) {
          past = true
          fill(null)
          return true
        }
        move(() => list.move(-1))
        return true
      case Gdk.KEY_Left:
      case Gdk.KEY_Right: {
        const by = keyval === Gdk.KEY_Right ? 1 : -1
        if (ctrl || shift) return false
        if (list.inGrid) move(() => list.step(by))
        else if (a?.adjust) {
          a.adjust(by)
          list.refresh(list.sel)
        } else return false
        return true
      }
      case Gdk.KEY_Tab:
      case Gdk.KEY_ISO_Left_Tab: {
        const rest = mode === "all" && list.items.length ? completion(entry.text, list.items[0].name) : ""
        if (rest) go("all", list.items[0].name)
        return true
      }
      case Gdk.KEY_BackSpace:
        // in an empty field it returns to everything
        if ((mode === "all" && !past) || entry.text) return false
        go("all", "")
        return true
      case Gdk.KEY_Return:
      case Gdk.KEY_KP_Enter:
        // a held key repeats: only its first press counts, or it would confirm a shutdown by itself
        if (enterHeld) return true
        enterHeld = true
        if (!shift && !alt) return false
        launch(a, shift ? "alt" : "extra")
        return true
      case Gdk.KEY_Delete:
        // plain Delete still edits the text
        if (!shift || !a?.remove) return false
        moved = true
        a.remove()
        return true
      case Gdk.KEY_c:
        // Ctrl+C on a file row copies its path, unless there's text selected to copy
        if (!ctrl || !a?.preview || entry.get_selection_bounds()[0]) return false
        close()
        copy(a.preview)
        return true
    }
    const nth = keyval - Gdk.KEY_1
    if ((ctrl || alt) && nth >= 0 && nth < MODES.length) {
      go(mode === MODES[nth][0] ? "all" : MODES[nth][0])
      return true
    }
    return false
  }

  // a click anywhere else closes the launcher. Its own window, under it: nearly transparent, since
  // one that draws nothing never appears
  away = (
    <window
      visible={false}
      name="launcher-away"
      namespace="launcher-away"
      class="LauncherAway"
      layer={Astal.Layer.TOP}
      keymode={Astal.Keymode.NONE}
      exclusivity={Astal.Exclusivity.IGNORE}
      anchor={Astal.WindowAnchor.TOP | Astal.WindowAnchor.BOTTOM | Astal.WindowAnchor.LEFT | Astal.WindowAnchor.RIGHT}
      application={app}
    >
      <box>
        <Gtk.GestureClick button={0} onPressed={() => close()} />
      </box>
    </window>
  ) as Astal.Window

  return (
    <window
      $={(self) => {
        win = self
        const key = new Gtk.EventControllerKey()
        key.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
        key.connect("key-pressed", (_, keyval, _code, state) => onKey(keyval, state))
        key.connect("key-released", (_, keyval) => {
          if (keyval === Gdk.KEY_Return || keyval === Gdk.KEY_KP_Enter) enterHeld = false
        })
        self.add_controller(key)

        const mv = new Gtk.EventControllerMotion()
        mv.connect("motion", (_, x, y) => {
          if (last && (x !== last[0] || y !== last[1])) armed = true
          last = [x, y]
        })
        self.add_controller(mv)

        // the window's empty part, under a short panel
        const click = new Gtk.GestureClick()
        click.connect("pressed", (_, _n, _x, y) => {
          if (y > panel.get_height()) close()
        })
        self.add_controller(click)
      }}
      visible={false}
      name="launcher"
      namespace="launcher"
      class="Launcher"
      layer={Astal.Layer.OVERLAY}
      keymode={Astal.Keymode.EXCLUSIVE}
      exclusivity={Astal.Exclusivity.IGNORE}
      // pinned from the top, so the field holds still while results change height
      anchor={Astal.WindowAnchor.TOP}
      marginTop={surfaceTop()}
      application={app}
    >
      <box widthRequest={WIDTH} heightRequest={WINDOW_H}>
        <box $={(self) => (panel = self)} class="lnch" orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.START} hexpand>
          <box class="lnch-field" heightRequest={FIELD_H}>
            <label $={(self) => (lead = self)} class="lnch-lead icon" label="search" />
            <overlay hexpand valign={Gtk.Align.CENTER}>
              <label $={(self) => (ghost = self)} class="lnch-ghost" useMarkup xalign={0} canTarget={false} />
              <entry
                $type="overlay"
                $={(self) => (entry = self)}
                placeholderText={HINT.all}
                onNotifyText={onText}
                onActivate={() => launch(list.selected)}
              />
            </overlay>
            <box class="lnch-modes" spacing={4} valign={Gtk.Align.CENTER}>
              {MODES.map(([m, symbol, name], i) => (
                <button
                  $={(self) => buttons.set(m, self)}
                  focusable={false}
                  focusOnClick={false}
                  tooltipText={`${name}  Ctrl+${i + 1}`}
                  onClicked={() => go(mode === m ? "all" : m)}
                >
                  <label class="icon" label={symbol} />
                </button>
              ))}
            </box>
          </box>
          <box $={(self) => (body = self)} class="lnch-body" visible={false}>
            {list.widget}
            {pane.widget}
            {message.widget}
          </box>
          <box $={(self) => (foot = self)} class="lnch-foot" heightRequest={FOOT_H} visible={false}>
            <box hexpand />
            <box spacing={14}>{keys.map((k) => k.box)}</box>
          </box>
        </box>
      </box>
    </window>
  )
}
