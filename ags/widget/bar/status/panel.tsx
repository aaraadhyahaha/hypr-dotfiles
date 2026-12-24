import { Gtk } from "ags/gtk4"
import { createRoot, createState } from "ags"
import { holdUntilInked, warmPanel } from "../../common/glassPopover"
import { cells, ModuleBody } from "../../common/modules"
import type { GlassMode } from "../glass/glass"
import { glassModeUnder } from "../quicksettings/cc"
import type { Column } from "../quicksettings/ccModel"
import { MENUBAR } from "../menubar/config"
import type { MenuHost, Panel } from "../menu/types"
import { columnUnder } from "./panelModel"

// Glass panels in the menu bar's host (bar.menubar): the content of the old bar's popovers, shown whole and
// in place. The engine puts them under their title; what is here is the glass mode and the hold for its ink.

/** What a title shows, and where a panel `w` by `h` under it lies on its monitor. */
export function anchor(content: () => Gtk.Widget, w: number, h: number) {
  let item: Gtk.Widget | null = null
  return {
    content: () => (item = content()),
    column(): Column | undefined {
      let title = item
      while (title && !title.has_css_class("mb-title")) title = title.get_parent()
      const root = title?.get_root() as Gtk.Widget | null | undefined
      const [ok, b] = title && root ? title.compute_bounds(root) : [false, null]
      return ok && b && root ? columnUnder(b.get_x() + b.get_width(), root.get_width(), MENUBAR.edge, w, h) : undefined
    },
  }
}

export function panel({ content, onKey, onKeyUp, onOpen, onClose }: {
  content: () => JSX.Element
  onKey?: Panel["onKey"]
  onKeyUp?: (keyval: number) => void
  onOpen?: () => void
  onClose?: () => void
}): Panel {
  return {
    kind: "panel",
    warm: true,
    onOpen,
    onClose,
    onKey,
    // the engine builds it from a timer, outside every scope. It lives as long as the bar
    build: (_host: MenuHost) =>
      createRoot(() => {
        const box = new Gtk.Box({ cssClasses: ["mb-panel"] })
        box.append(content() as Gtk.Widget)
        holdUntilInked(box)
        warmPanel(box)
        if (onKeyUp)
          // the engine passes presses only, and the panel itself seldom has the focus
          box.connect("notify::root", () => {
            const keys = new Gtk.EventControllerKey({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
            keys.connect("key-released", (_c, keyval: number) => onKeyUp(keyval))
            ;(box.get_root() as Gtk.Window | null)?.add_controller(keys)
          })
        return box
      }),
  }
}

/** A title's content and its panel of modules (core.modules), as ModulePopover is for the glass pills. */
export function modulePanel(
  { class: cls, width = 4, height, onVisible }: { class: string; width?: number; height: number; onVisible?: (visible: boolean) => void },
  title: () => Gtk.Widget,
  modules: () => JSX.Element | JSX.Element[],
): { content: () => Gtk.Widget; opens: Panel } {
  const [mode, setMode] = createState<GlassMode>("regular")
  const at = anchor(title, cells(width), height)
  return {
    content: at.content,
    opens: panel({
      onOpen: () => {
        setMode(glassModeUnder(at.column()))
        onVisible?.(true)
      },
      onClose: () => onVisible?.(false),
      content: () => (
        <ModuleBody class={cls} width={width} mode={mode}>
          {modules()}
        </ModuleBody>
      ),
    }),
  }
}
