import GLib from "gi://GLib"
import { Gtk } from "ags/gtk4"
import { Motion, ENTER, MOTION, type Anim } from "./motion"
import type { From } from "./bloom"

// What the glass popovers (Control Center, Pomodoro) share on top of GlassSurface: tints, entrance
// and shader warm-up. They float as separate modules with no panel behind them.

// modules and panels sit at their area's edges, so a drop shadow would be cut off flat: no
// shadow, and no merging across the grid's gaps
export const MODULE_PARAMS = { merge: 0, shadow: 0 }
// ink per module, white at 4.5:1 on the mean backdrop and 3:1 on its brightest tenth (dark ink
// at 4.5:1): the CC floats with no panel, so it dims more than other glass (PRINCIPLES Precedents)
export const FLOOR = { worst: 4.5, lightWorst: 3, maxDim: 0.85 }
// large glass (the media card, the panels): its mean says little about what is under one line of
// text, so white keeps 4.5:1 on the brightest tenth too: 6, since a sub line is drawn at 82%
export const LARGE_FLOOR = { ...FLOOR, lightWorst: 6 }

// The modules' glyphs stay hidden (`glass-pending`) for the few frames it takes to judge their ink.
// Hold glass and glyphs back together until then, so the glass never shows empty, and enter as one.
// `from`: the side it arrives from.
export function enterWhenInked(pop: Gtk.Popover, motion: Motion, from: From = "top") {
  const d = -ENTER.glass.from.y
  const offset = from === "bottom" ? { y: d } : from === "left" ? { x: -d } : from === "right" ? { x: d } : { y: -d }
  const enter = { ...ENTER.glass, from: { ...offset, opacity: 0 } } satisfies Anim
  let fallback = 0
  const stopWaiting = () => {
    if (fallback) GLib.source_remove(fallback)
    fallback = 0
  }
  const walk = (w: Gtk.Widget) => {
    if (w.has_css_class("glass-shape"))
      w.connect("notify::css-classes", () => {
        if (!fallback || w.has_css_class("glass-pending")) return
        stopWaiting()
        motion.animate(enter)
      })
    for (let c = w.get_first_child(); c; c = c.get_next_sibling()) walk(c)
  }
  walk(motion)
  pop.connect("notify::visible", () => {
    stopWaiting()
    if (!pop.visible) return
    motion.stop()
    motion.set(enter.from)
    // never stay invisible if no shape reports
    fallback = GLib.timeout_add(GLib.PRIORITY_DEFAULT, MOTION.enter, () => {
      fallback = 0
      motion.animate(enter)
      return GLib.SOURCE_REMOVE
    })
  })
}

// Realizing a glass area creates its GL context and compiles its shader: 80-190ms of blocked main
// loop, which used to land on the first click that opened a glass popover. Do it ahead of time,
// once the bar is up: one area per step across every popover, so no single stall adds up.
const WARM_STEP = 1000 // ms between areas (not a motion duration)
let cold: { pop: Gtk.Popover; area: Gtk.Widget }[] = []
let warming = 0

function warmNext() {
  const next = cold.shift()
  if (!next) {
    warming = 0
    return GLib.SOURCE_REMOVE
  }
  if (next.pop.get_parent()?.get_realized()) next.area.realize()
  return GLib.SOURCE_CONTINUE
}

export function warmGlass(pop: Gtk.Popover) {
  pop.connect("destroy", () => (cold = cold.filter((c) => c.pop !== pop)))
  const start = () => {
    cold = cold.filter((c) => c.pop !== pop)
    const walk = (w: Gtk.Widget) => {
      // GlassSurface: the area is the overlay's first child
      if (w.has_css_class("glass-surface")) cold.push({ pop, area: w.get_first_child()! })
      else for (let c = w.get_first_child(); c; c = c.get_next_sibling()) walk(c)
    }
    walk(pop)
    warming ||= GLib.timeout_add(GLib.PRIORITY_LOW, WARM_STEP, warmNext)
  }
  // JSX builds the popover before its button: warm up once that button is on screen
  const id = pop.connect("notify::parent", () => {
    pop.disconnect(id)
    pop.get_parent()?.connect("map", start)
  })
}
