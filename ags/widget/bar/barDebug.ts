import app from "ags/gtk4/app"
import { Gtk } from "ags/gtk4"
import { caffeineOn, setCaffeine } from "../../service/caffeine"
import { setPage } from "./quicksettings/cc"

// `ags request bar-debug …`: drive bar states a script can't click (captures, comparisons).
//   hover <css-class> on|off   prelight the first bar widget with that class
//   caffeine on|off            the real toggle (stops/starts hypridle)
//   popup <css-class> on|off   open / close the popover of the first bar menubutton with that class
//   popup <css-class> bounds   the open popover's surface "x y w h" in logical px, relative to the bar
//   cc-page cc|wifi|bt|audio|power  which page the Control Center shows
export function barDebug(args: string[]): string {
  const [cmd, a, b] = args
  if (cmd === "caffeine") {
    // only on a change: turning it off starts hypridle, so never a second one
    caffeineOn().then((on) => {
      if (on !== (a === "on")) setCaffeine(a === "on")
    })
    return "ok"
  }
  if (cmd === "hover") {
    let w = app.get_windows().filter((x) => x.name === "bar").map((x) => find(x, a)).find(Boolean)
    if (!w) return `no bar widget with class ${a}`
    if (w instanceof Gtk.MenuButton) w = w.get_first_child()! // the styled `menubutton > button`
    if (b === "off") w.unset_state_flags(Gtk.StateFlags.PRELIGHT)
    else w.set_state_flags(Gtk.StateFlags.PRELIGHT, false)
    return "ok"
  }
  if (cmd === "cc-page") {
    setPage(a as Parameters<typeof setPage>[0])
    return "ok"
  }
  if (cmd === "popup") {
    const w = app.get_windows().filter((x) => x.name === "bar").map((x) => find(x, a)).find(Boolean)
    if (!(w instanceof Gtk.MenuButton)) return `no bar menubutton with class ${a}`
    if (b === "bounds") {
      const pop = w.get_popover()
      const surf = pop?.get_native()?.get_surface() as unknown as { get_position_x(): number; get_position_y(): number } | null
      if (!pop?.get_visible() || !surf) return "closed"
      return `${surf.get_position_x()} ${surf.get_position_y()} ${pop.get_width()} ${pop.get_height()}`
    }
    b === "off" ? w.popdown() : w.popup()
    return "ok"
  }
  return "bar-debug: hover <class> on|off | caffeine on|off | popup <class> on|off|bounds | cc-page <page>"
}

function find(w: Gtk.Widget, cls: string): Gtk.Widget | null {
  if (w.has_css_class(cls)) return w
  for (let c = w.get_first_child(); c; c = c.get_next_sibling()) {
    const r = find(c, cls)
    if (r) return r
  }
  return null
}
