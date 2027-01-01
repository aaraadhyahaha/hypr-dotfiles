import { prefs } from "../../../service/prefs"
import { setInput } from "../../../service/hyprPrefs"
import type { Page } from "../types"

export const trackpad: Page = {
  id: "trackpad",
  title: "Trackpad",
  icon: "trackpad_input",
  groups: [
    [
      {
        kind: "slider",
        label: "Pointer speed",
        value: prefs.as((p) => p.pointerSpeed),
        set: (v) => setInput({ pointerSpeed: v }),
        min: -1,
        max: 1,
        step: 0.05,
        // whole twentieths, so no 0.35000000000000003 reaches the file
        snap: (v) => Math.round(v * 20) / 20,
        text: (v) => `${Math.round((v + 1) * 50)}%`,
      },
      {
        kind: "switch",
        label: "Natural scrolling",
        value: prefs.as((p) => p.naturalScroll),
        set: (on) => setInput({ naturalScroll: on }),
      },
    ],
  ],
}
