import app from "ags/gtk4/app"
import { Gtk } from "ags/gtk4"
import { caffeineOn, setCaffeine } from "./modules/Caffeine"

// `ags request bar-debug …`: drive bar states a script can't click (captures, comparisons).
//   hover <css-class> on|off   prelight the first bar widget with that class
//   caffeine on|off            the real toggle (stops/starts hypridle)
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
  return "bar-debug: hover <class> on|off | caffeine on|off"
}

function find(w: Gtk.Widget, cls: string): Gtk.Widget | null {
  if (w.has_css_class(cls)) return w
  for (let c = w.get_first_child(); c; c = c.get_next_sibling()) {
    const r = find(c, cls)
    if (r) return r
  }
  return null
}
