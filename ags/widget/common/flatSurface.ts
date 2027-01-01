import { Gtk } from "ags/gtk4"

// The menu bar's panels (bar/status/panel.tsx, _barpanel.scss): content straight on the menus' card. The classes give
// it white ink (_flatsurface.scss and the panels' own partials); hover and on-states are plain CSS.

// the first widget with one of `classes` on each branch under `root`
function mark(root: Gtk.Widget, classes: string[]) {
  for (let c = root.get_first_child(); c; c = c.get_next_sibling()) {
    const w: Gtk.Widget = c
    if (w instanceof Gtk.Popover) continue
    if (classes.some((k) => w.has_css_class(k))) {
      w.add_css_class("flat-shape")
      w.add_css_class("ink-light")
    } else mark(w, classes)
  }
}

/** `tiles`: the classes of its modules, each of which carries the ink for itself. */
export function flatSurface(children: JSX.Element, tiles: string[] = []): Gtk.Widget {
  const content = children as unknown as Gtk.Widget
  const box = new Gtk.Box({ cssClasses: ["flat-surface", "live"] })
  content.add_css_class("flat-content")
  content.add_css_class("ink-light")
  content.hexpand = true
  mark(content, tiles)
  box.append(content)
  return box
}
