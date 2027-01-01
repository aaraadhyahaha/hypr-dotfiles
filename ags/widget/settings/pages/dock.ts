import { config, update } from "../../dock/store"
import { patchFor, ROWS, sliderText, sliderValue } from "../../dock/settingsModel"
import type { SegmentKey, SliderKey, SwitchKey } from "../../dock/settingsModel"
import type { Page, Row } from "../types"

// a row of the dock's own popover, so both say the same
const row = (key: SegmentKey | SwitchKey | SliderKey, hint?: string): Row => {
  const r = ROWS.find((r) => r.key === key)!
  switch (r.kind) {
    case "switch":
      return { kind: "switch", label: r.label, hint, value: config.as((c) => c[r.key]), set: (on) => update(patchFor(r.key, on)) }
    case "segment":
      return { kind: "segment", label: r.label, hint, value: config.as((c) => c[r.key]), set: (v) => update(patchFor(r.key, v)), choices: r.choices }
    case "slider": {
      const { needs } = r
      return {
        kind: "slider",
        label: r.label,
        value: config.as((c) => c[r.key]),
        set: (v) => update(patchFor(r.key, v)),
        min: r.min,
        max: r.max,
        step: r.step,
        snap: (v) => sliderValue(r.key, v),
        text: (v) => sliderText(r.key, v),
        needs: needs && config.as((c) => c[needs]),
      }
    }
  }
}

export const dock: Page = {
  id: "dock",
  title: "Dock",
  icon: "dock_to_bottom",
  groups: [
    [row("mode", "Dodge hides it under windows"), row("position"), row("iconSize")],
    [row("magnify"), row("magnification")],
    [row("showRecent"), row("previews"), row("indicators"), row("bounce")],
    [row("minimizeInto"), row("minimizeEffect"), row("clickFocused")],
  ],
}
