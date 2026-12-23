import type { Mode, Position } from "./types.ts"

export const ICON_MIN = 32
export const ICON_MAX = 96
export const MAG_MAX = 2

// Dwell delays and timeouts in ms. Behaviour, not animation: animation durations come from MOTION.*.
export const TIMING = {
  reveal: 250, // pointer rests on the screen edge (long enough that reaching for the edge in passing does not reveal)
  hide: 400, // pointer left, or a window moved over the dock
  spring: 600, // a drag rests on an app icon
  sharpen: 50, // pointer stopped: the magnified icons are redrawn pixel-exact
  hold: 500, // press and hold opens the menu
  preview: 200, // pointer rests on a running app
  previewShoot: 80, // the same, when its windows are captured, so the pictures are there when the previews open
  previewRenew: 400, // previews stay open on an older picture: take a new one
  previewSwitch: 120, // another icon crossed on the way from the dock to the previews
  previewClose: 180, // pointer left the icon and the previews
  previewShrunk: 1200, // the same, when closing a card moved the previews from under the pointer
  launch: 8000, // give up waiting for a launched app's window
  typeahead: 800, // the dock's type-to-jump: keys closer together than this spell one name
  scrollIdle: 500, // a scroll burst is over: forget its remainder and the window it was cycling to
  audioShow: 500, // sound must last this long before an icon says so: a notification's blip doesn't
  audioHide: 1000, // and the sign stays this long after it stops: a track change doesn't blink it
}

export type Stack = { path: string; view: "grid" | "fan" | "list"; sort: "name" | "modified" }

export type DockConfig = {
  enabled: boolean
  position: Position
  mode: Mode
  iconSize: number
  magnify: boolean
  magnification: number
  indicators: boolean
  bounce: boolean
  showRecent: boolean
  clickFocused: "cycle" | "minimize" | "none"
  minimizeInto: "dock" | "app"
  minimizeEffect: "genie" | "scale" | "none"
  restoreTo: "current" | "origin"
  monitors: "primary" | "all"
  previews: boolean
  trash: boolean
  pinned: string[]
  stacks: Stack[]
  openAtLogin: string[]
  assign: Record<string, number> // lowercase window class → workspace 1..10
}

export const DEFAULTS: DockConfig = {
  enabled: true,
  position: "bottom",
  mode: "dodge",
  iconSize: 48,
  magnify: true,
  magnification: 1.5,
  indicators: true,
  bounce: true,
  showRecent: true,
  clickFocused: "cycle",
  minimizeInto: "dock",
  minimizeEffect: "genie",
  restoreTo: "current",
  monitors: "primary",
  previews: true,
  trash: true,
  pinned: [],
  stacks: [{ path: "~/Downloads", view: "grid", sort: "modified" }],
  openAtLogin: [],
  assign: {},
}

const oneOf = <T extends string>(v: unknown, all: readonly T[], or: T): T =>
  all.includes(v as T) ? (v as T) : or
const bool = (v: unknown, or: boolean) => (typeof v === "boolean" ? v : or)
const num = (v: unknown, lo: number, hi: number, or: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or

/** icons sit on even logical px, so they stay sharp at scale 1.5 (DESIGN.md › Bar) */
export const evenSize = (v: number) => 2 * Math.round(v / 2)

const strings = (v: unknown) =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && x !== ""))] : null

function stacks(v: unknown): Stack[] {
  if (!Array.isArray(v)) return DEFAULTS.stacks.map((s) => ({ ...s }))
  return v
    .filter((s) => s && typeof s.path === "string" && s.path !== "")
    .map((s) => ({
      path: s.path,
      view: oneOf(s.view, ["grid", "fan", "list"], "grid"),
      sort: oneOf(s.sort, ["name", "modified"], "modified"),
    }))
}

function assign(v: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (v && typeof v === "object" && !Array.isArray(v))
    for (const [cls, ws] of Object.entries(v))
      if (cls && Number.isInteger(ws) && (ws as number) >= 1 && (ws as number) <= 10) out[cls.toLowerCase()] = ws as number
  return out
}

export function normalize(raw: unknown): DockConfig {
  const r = (raw ?? {}) as Record<string, unknown>
  const d = DEFAULTS
  return {
    enabled: bool(r.enabled, d.enabled),
    position: oneOf(r.position, ["bottom", "left", "right"], d.position),
    mode: oneOf(r.mode, ["always", "dodge", "autohide"], d.mode),
    iconSize: evenSize(num(r.iconSize, ICON_MIN, ICON_MAX, d.iconSize)),
    magnify: bool(r.magnify, d.magnify),
    magnification: num(r.magnification, 1, MAG_MAX, d.magnification),
    indicators: bool(r.indicators, d.indicators),
    bounce: bool(r.bounce, d.bounce),
    showRecent: bool(r.showRecent, d.showRecent),
    clickFocused: oneOf(r.clickFocused, ["cycle", "minimize", "none"], d.clickFocused),
    minimizeInto: oneOf(r.minimizeInto, ["dock", "app"], d.minimizeInto),
    minimizeEffect: oneOf(r.minimizeEffect, ["genie", "scale", "none"], d.minimizeEffect),
    restoreTo: oneOf(r.restoreTo, ["current", "origin"], d.restoreTo),
    monitors: oneOf(r.monitors, ["primary", "all"], d.monitors),
    previews: bool(r.previews, d.previews),
    trash: bool(r.trash, d.trash),
    pinned: strings(r.pinned) ?? [],
    stacks: stacks(r.stacks),
    openAtLogin: strings(r.openAtLogin) ?? [],
    assign: assign(r.assign),
  }
}

/** ok: false means the text was unusable, so the caller keeps it as .bak before saving over it */
export function parseConfig(text: string | null): { config: DockConfig; ok: boolean } {
  if (text === null) return { config: normalize({}), ok: true }
  try {
    const raw = JSON.parse(text)
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { config: normalize({}), ok: false }
    return { config: normalize(raw), ok: true }
  } catch {
    return { config: normalize({}), ok: false }
  }
}

export const serializeConfig = (c: DockConfig) => JSON.stringify({ version: 1, ...c }, null, 2) + "\n"
