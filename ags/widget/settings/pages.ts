import type { Accessor } from "ags"
import { config, update } from "../dock/store"
import { ICON_MAX, ICON_MIN, MAG_MAX } from "../dock/configModel"
import { patchFor, sliderValue, type SegmentKey, type SwitchKey } from "../dock/settingsModel"
import type { PageOf } from "./settingsModel"

// The pages of the Settings app, as rows bound to the state they change (Settings.tsx draws them).
// A row reads through `value` and writes through `set`; changes apply at once.

type Base = { label: string; hint?: string; needs?: Accessor<boolean> } // dimmed while `needs` is false
export type Row = Base &
  (
    | { kind: "switch"; value: Accessor<boolean>; set: (on: boolean) => void }
    | { kind: "segment"; value: Accessor<string>; set: (v: string) => void; choices: { value: string; text: string }[] }
    | {
        kind: "slider"
        value: Accessor<number>
        set: (v: number) => void
        min: number
        max: number
        step: number
        snap: (raw: number) => number
        text: (v: number) => string
      }
  )
export type Page = PageOf<Row>

const dockSwitch = (key: SwitchKey, label: string): Row => ({
  kind: "switch",
  label,
  value: config.as((c) => c[key]),
  set: (on) => update(patchFor(key, on)),
})

const dockSegment = (key: SegmentKey, label: string, choices: [string, string][], hint?: string): Row => ({
  kind: "segment",
  label,
  hint,
  value: config.as((c) => c[key]),
  set: (v) => update(patchFor(key, v)),
  choices: choices.map(([value, text]) => ({ value, text })),
})

const dock: Page = {
  id: "dock",
  title: "Dock",
  icon: "apps",
  groups: [
    [
      dockSegment("mode", "Hide", [["always", "Never"], ["dodge", "Dodge"], ["autohide", "Auto"]], "Dodge hides it under windows"),
      dockSegment("position", "Position", [["left", "Left"], ["bottom", "Bottom"], ["right", "Right"]]),
      {
        kind: "slider",
        label: "Icon size",
        value: config.as((c) => c.iconSize),
        set: (v) => update({ iconSize: v }),
        min: ICON_MIN,
        max: ICON_MAX,
        step: 2,
        snap: (v) => sliderValue("iconSize", v),
        text: String,
      },
    ],
    [
      dockSwitch("magnify", "Magnification"),
      {
        kind: "slider",
        label: "Amount",
        value: config.as((c) => c.magnification),
        set: (v) => update({ magnification: v }),
        min: 1,
        max: MAG_MAX,
        step: 0.05,
        snap: (v) => sliderValue("magnification", v),
        text: (v) => `${Math.round(v * 100)}%`,
        needs: config.as((c) => c.magnify),
      },
    ],
    [
      dockSwitch("showRecent", "Recent apps"),
      dockSwitch("previews", "Window previews"),
      dockSwitch("indicators", "Running indicators"),
      dockSwitch("bounce", "Launch animation"),
    ],
    [
      dockSegment("minimizeInto", "Minimize into", [["dock", "Dock"], ["app", "App"]]),
      dockSegment("clickFocused", "Click focused app", [["cycle", "Cycle"], ["minimize", "Minimize"], ["none", "Nothing"]]),
    ],
  ],
}

export const PAGES: Page[] = [dock]
