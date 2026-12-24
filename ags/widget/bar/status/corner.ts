import { createComputed } from "ags"
import { prefs } from "../../../service/prefs"
import { privacy } from "../../../service/privacy"
import { recFps, recording, stopRecording } from "../../../service/recorder"
import { watchCaffeine } from "../../../service/caffeine"
import { MEDIA_MENU, mediaState } from "../../media/Media"
import {
  POMODORO_MENU, pomodoroActive, pomodoroModules, pomodoroTime, pomodoroTip,
} from "../../pomodoropill/PomodoroPill"
import { fpsLabel } from "../../screenshot/model"
import type { MenuHost, Title } from "../menu/types"
import { DATE_MENU, dateModules } from "../modules/DateMenu"
import { PRIVACY_MENU, privacyModules, usedBy } from "../modules/Privacy"
import { pickGlassMode, setHolder, setOpen, setPage } from "../quicksettings/cc"
import { ControlCenter, pageKeys } from "../quicksettings/QuickSettings"
import { clock, controlCenterIcon, cpuReading, glyph, iconAnd, memoryReading, privacy as privacyIcons, recording as recordingDot } from "./cornerParts"
import { anchor, modulePanel, panel } from "./panel"

// The corner of the menu bar: what is only there while active, the Control Center and the clock
// (bar.menubar). Their panels hold the same modules as the glass pills' popovers.

const CC_SIZE = { w: 360, h: 500 } // roughly, to ask what is under it

/** only there while active: privacy, recording, Pomodoro, media. Before them the readings asked for in Settings */
export function activeTitles(host: MenuHost): Title[] {
  const media = mediaState()
  // resetting a timer in its own panel must not take the panel away
  const kept = (id: string, on: () => boolean) => createComputed(() => on() || host.openId() === id)
  return [
    { id: "cpu", look: "status", content: cpuReading, visible: prefs.as((p) => p.barCpu) },
    { id: "memory", look: "status", content: memoryReading, visible: prefs.as((p) => p.barMemory) },
    {
      id: "privacy", look: "status", align: "right",
      ...modulePanel(PRIVACY_MENU, privacyIcons, privacyModules),
      visible: privacy.as((p) => p.level !== "none"),
      tooltip: usedBy,
    },
    {
      id: "recording", look: "status", content: recordingDot,
      press: () => stopRecording(),
      visible: recording,
      tooltip: recFps.as((f) => `Stop recording · ${fpsLabel(f)}`),
    },
    {
      id: "pomodoro", look: "status", align: "right",
      ...modulePanel(POMODORO_MENU, () => iconAnd("timer", pomodoroTime), pomodoroModules),
      visible: kept("pomodoro", pomodoroActive),
      tooltip: pomodoroTip,
    },
    {
      id: "media", look: "status", align: "right",
      ...modulePanel(MEDIA_MENU, () => glyph("music_note"), media.modules),
      visible: media.current.as(Boolean),
      tooltip: media.controls.as((c) => c.track),
      onScroll: media.scroll,
      onMiddle: media.playPause,
    },
  ]
}

function controlCenter(host: MenuHost): Title {
  watchCaffeine()
  const at = anchor(controlCenterIcon, CC_SIZE.w, CC_SIZE.h)
  const keys = pageKeys()
  return {
    id: "cc", look: "status", align: "right",
    content: at.content,
    opens: panel({
      content: ControlCenter,
      onKey: keys.press,
      onKeyUp: keys.release,
      onOpen: () => {
        setHolder({ shown: () => host.openId.get() === "cc", show: () => host.open("cc"), hide: host.close })
        pickGlassMode(at.column())
        setOpen(true)
      },
      onClose: () => {
        keys.clear()
        setOpen(false)
        setPage("cc")
      },
    }),
  }
}

function dateAndTime(): Title {
  const { onVisible, modules } = dateModules()
  return { id: "clock", look: "last", align: "right", ...modulePanel({ ...DATE_MENU, onVisible }, clock, modules) }
}

/** Control Center, date and time */
export const cornerTitles = (host: MenuHost): Title[] => [controlCenter(host), dateAndTime()]
