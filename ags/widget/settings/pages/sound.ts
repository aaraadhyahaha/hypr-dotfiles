import { createBinding, createComputed, createState } from "ags"
import AstalWp from "gi://AstalWp?version=0.1"
import { byName, full, outputIcon, shortNames } from "../../bar/quicksettings/audio"
import { prefs, updatePrefs } from "../../../service/prefs"
import type { ListItem, Page, Row } from "../types"
import { clamp } from "../../../service/values"

const audio = AstalWp.get_default()?.audio
const none = createState<AstalWp.Endpoint[]>([])[0]
const speakers = audio ? createBinding(audio, "speakers").as(byName) : none
const mics = audio ? createBinding(audio, "microphones").as(byName) : none

const devices = (label: "Output" | "Input", list: typeof speakers, icon: (e: AstalWp.Endpoint) => string): Row => ({
  kind: "list",
  label,
  empty: createState(`No ${label.toLowerCase()} device`)[0],
  // bindings made inside a computed are dropped and remade on each run, so none pile up
  items: createComputed((): ListItem[] => {
    const all = [...speakers(), ...mics()]
    for (const e of all) createBinding(e, "description")()
    const names = shortNames(all)
    return list().map((e) => ({
      id: String(e.id),
      label: names.get(e) ?? full(e),
      sub: label,
      icon: icon(e),
      on: createBinding(e, "isDefault")(),
      onClick: () => e.set_is_default(true),
    }))
  }),
})

// `endpoint` is AstalWp's stand-in for whichever device is the default, so its bindings follow that
function level(label: string, mute: string, endpoint: AstalWp.Endpoint | null | undefined, list: typeof speakers): Row[] {
  if (!endpoint) return []
  const visible = list.as((l) => l.length > 0)
  return [
    {
      kind: "slider",
      label,
      visible,
      value: createBinding(endpoint, "volume").as((v) => Math.round(v * 100)),
      set: (v) => {
        endpoint.volume = v / 100
        if (endpoint.mute && v > 0) endpoint.mute = false
      },
      live: true,
      min: 0,
      max: 100,
      step: 1,
      snap: (v) => clamp(Math.round(v), 0, 100),
      text: (v) => `${v}%`,
    },
    {
      kind: "switch",
      label: mute,
      visible,
      value: createBinding(endpoint, "mute"),
      set: (on) => (endpoint.mute = on),
    },
  ]
}

export const sound: Page = {
  id: "sound",
  title: "Sound",
  icon: "volume_up",
  groups: [
    level("Volume", "Mute", audio?.defaultSpeaker, speakers),
    [devices("Output", speakers, outputIcon)],
    [
      {
        kind: "switch",
        label: "System sounds",
        hint: "Notifications, timers, low battery, locking and unlocking",
        value: prefs.as((p) => p.sounds),
        set: (on) => updatePrefs({ sounds: on }),
      },
    ],
    [...level("Microphone level", "Mute microphone", audio?.defaultMicrophone, mics), devices("Input", mics, () => "mic")],
  ],
}
