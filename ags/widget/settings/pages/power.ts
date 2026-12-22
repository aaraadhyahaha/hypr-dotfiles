import { awake, caffeineOn, setCaffeine } from "../../../service/caffeine"
import { setIdle } from "../../../service/idle"
import { prefs } from "../../../service/prefs"
import {
  hasLimit,
  limitOn,
  profile,
  PROFILES,
  refresh,
  setPowerProfile,
  toggleLimit,
} from "../../bar/modules/BatteryPanel"
import type { Page, Row } from "../types"

const timer = (key: "dimAfter" | "lockAfter" | "sleepAfter", label: string, choices: [number, string][]): Row => ({
  kind: "segment",
  label,
  value: prefs.as((p) => String(p[key])),
  set: (v) => setIdle({ [key]: Number(v) }),
  choices: choices.map(([value, text]) => ({ value: String(value), text })),
  needs: awake.as((a) => !a),
})

export const power: Page = {
  id: "power",
  title: "Power and battery",
  icon: "battery_5_bar",
  groups: [
    [
      {
        kind: "segment",
        label: "Power mode",
        value: profile,
        set: setPowerProfile,
        choices: PROFILES.map((p) => ({ value: p.id, text: p.label })),
        // set only when powerprofilesctl is there and answered
        visible: profile.as(Boolean),
      },
      {
        kind: "switch",
        label: "Charge limit",
        hint: "Stops charging early to spare the battery",
        value: limitOn,
        // flips what the battery reports, which is what the switch shows
        set: () => toggleLimit(),
        visible: limitOn.as(() => hasLimit),
      },
    ],
    [
      {
        kind: "switch",
        label: "Keep screen awake",
        hint: "Pauses the three timers below",
        value: awake,
        set: setCaffeine,
      },
      timer("dimAfter", "Dim after", [[60, "1 min"], [150, "2.5 min"], [300, "5 min"]]),
      timer("lockAfter", "Lock after", [[120, "2 min"], [300, "5 min"], [900, "15 min"]]),
      timer("sleepAfter", "Sleep after", [[600, "10 min"], [1800, "30 min"], [0, "Never"]]),
    ],
  ],
  refresh: () => {
    refresh()
    caffeineOn()
  },
}
