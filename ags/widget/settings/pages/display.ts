import { prefs } from "../../../service/prefs"
import { NIGHT_MAX, NIGHT_MIN, SCALES } from "../../../service/prefsModel"
import { setScale } from "../../../service/hyprPrefs"
import { checkGray, checkNight, grayOn, nightOn, setGray, setNight, setNightK } from "../../bar/quicksettings/cc"
import { brightness, changeBrightness, hasBacklight, refreshBrightness } from "../../bar/quicksettings/brightness"
import type { Page } from "../types"

export const display: Page = {
  id: "display",
  title: "Display",
  icon: "light_mode",
  refresh: () => {
    checkNight()
    checkGray()
    refreshBrightness()
  },
  groups: [
    [
      {
        kind: "slider",
        label: "Brightness",
        value: brightness,
        set: changeBrightness,
        live: true,
        min: 1,
        max: 100,
        step: 1,
        snap: Math.round,
        text: (v) => `${v}%`,
        visible: hasBacklight,
      },
      {
        kind: "segment",
        label: "Scale",
        value: prefs.as((p) => String(p.scale)),
        set: (v) => setScale(Number(v)),
        choices: SCALES.map((s) => ({ value: String(s), text: String(s) })),
      },
    ],
    [
      { kind: "switch", label: "Night Light", value: nightOn, set: setNight },
      {
        kind: "slider",
        label: "Warmth",
        hint: "Lower is warmer",
        value: prefs.as((p) => p.nightK),
        set: setNightK,
        min: NIGHT_MIN,
        max: NIGHT_MAX,
        step: 100,
        snap: (v) => Math.round(v / 100) * 100,
        text: (v) => `${v} K`,
      },
    ],
    [{ kind: "switch", label: "Greyscale", value: grayOn, set: setGray }],
  ],
}
