import { Gtk } from "ags/gtk4"
import { createRoot } from "ags"
import { FlatModules } from "../../common/modules"
import type { MenuHost, Panel } from "../menu/types"

// Panels in the menu bar's host (bar.menubar): the old bar's popovers' content on one dark card, the same
// surface as the menus (_barpanel.scss). The engine puts them under their title.

export function panel({ content, class: cls = "", onKey, onKeyUp, onOpen, onClose }: {
  content: () => JSX.Element
  class?: string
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
        const box = new Gtk.Box({ cssClasses: ["mb-menu", "mb-panel", ...cls.split(" ").filter(Boolean)] })
        box.append(content() as Gtk.Widget)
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

/** A panel of modules (core.modules), as ModulePopover is for the glass pills. `tiles`: each module on a tile of its own. */
export const modulePanel = (
  { class: cls, onVisible }: { class: string; onVisible?: (visible: boolean) => void },
  modules: () => JSX.Element | JSX.Element[],
  tiles = false,
): Panel =>
  panel({
    class: tiles ? "tiles" : "",
    onOpen: () => onVisible?.(true),
    onClose: () => onVisible?.(false),
    content: () => <FlatModules class={cls}>{modules()}</FlatModules>,
  })
