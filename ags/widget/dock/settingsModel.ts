import { evenSize, ICON_MAX, ICON_MIN, MAG_MAX } from "./configModel.ts"
import type { DockConfig } from "./configModel.ts"
import { clamp } from "../../service/values.ts"

// The dock's settings, one row each: the popover (Settings.tsx) shows them in this order, the Settings app
// (settings/pages/dock.ts) in groups of its own.
// Pure data and rounding; the widgets only build rows from it.

export type Choice = { value: string; text: string }
export type SegmentKey = "mode" | "position" | "minimizeInto" | "minimizeEffect" | "clickFocused"
export type SwitchKey = "magnify" | "showRecent" | "previews" | "indicators" | "bounce"
export type SliderKey = "iconSize" | "magnification"

export type Row =
  | { kind: "segment"; key: SegmentKey; label: string; choices: Choice[] }
  | { kind: "switch"; key: SwitchKey; label: string }
  | { kind: "slider"; key: SliderKey; label: string; min: number; max: number; step: number; needs?: SwitchKey }

const seg = (key: SegmentKey, label: string, choices: [string, string][]): Row => ({
  kind: "segment",
  key,
  label,
  choices: choices.map(([value, text]) => ({ value, text })),
})

export const ROWS: Row[] = [
  seg("mode", "Hide", [["always", "Never"], ["dodge", "Dodge"], ["autohide", "Auto"]]),
  seg("position", "Position", [["left", "Left"], ["bottom", "Bottom"], ["right", "Right"]]),
  { kind: "slider", key: "iconSize", label: "Icon size", min: ICON_MIN, max: ICON_MAX, step: 2 },
  { kind: "switch", key: "magnify", label: "Magnification" },
  { kind: "slider", key: "magnification", label: "Amount", min: 1, max: MAG_MAX, step: 0.05, needs: "magnify" },
  { kind: "switch", key: "showRecent", label: "Recent apps" },
  { kind: "switch", key: "previews", label: "Window previews" },
  { kind: "switch", key: "indicators", label: "Running indicators" },
  { kind: "switch", key: "bounce", label: "Launch animation" },
  seg("minimizeInto", "Minimize into", [["dock", "Dock"], ["app", "App"]]),
  seg("minimizeEffect", "Effect", [["genie", "Genie"], ["scale", "Scale"], ["none", "None"]]),
  seg("clickFocused", "Click focused app", [["cycle", "Cycle"], ["minimize", "Minimize"], ["none", "Nothing"]]),
]

/** the value a slider position means: icon sizes on even px, magnification in 0.05 steps, both clamped */
export function sliderValue(key: SliderKey, raw: number): number {
  if (key === "iconSize") return evenSize(clamp(raw, ICON_MIN, ICON_MAX))
  return Math.round(clamp(raw, 1, MAG_MAX) * 20) / 20
}

export const sliderText = (key: SliderKey, v: number) => (key === "iconSize" ? `${v}` : `${Math.round(v * 100)}%`)

/** the config patch for a row's new value */
export function patchFor(key: SegmentKey | SwitchKey | SliderKey, value: string | boolean | number): Partial<DockConfig> {
  return { [key]: value } as Partial<DockConfig>
}
