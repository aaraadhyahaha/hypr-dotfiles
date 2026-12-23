import { config, update } from "../../dock/store"
import { ICON_MAX, ICON_MIN, MAG_MAX } from "../../dock/configModel"
import { patchFor, sliderValue, type SegmentKey, type SwitchKey } from "../../dock/settingsModel"
import type { Page, Row } from "../types"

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

export const dock: Page = {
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
      dockSegment("minimizeEffect", "Effect", [["genie", "Genie"], ["scale", "Scale"], ["none", "None"]]),
      dockSegment("clickFocused", "Click focused app", [["cycle", "Cycle"], ["minimize", "Minimize"], ["none", "Nothing"]]),
    ],
  ],
}
