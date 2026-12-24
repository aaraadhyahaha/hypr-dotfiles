import { createComputed } from "ags"
import { prefs } from "../../../service/prefs"
import { privacy } from "../../../service/privacy"
import { recFps, recording, stopRecording } from "../../../service/recorder"
import { watchCaffeine } from "../../../service/caffeine"
import { MEDIA_MENU, mediaState } from "../../media/Media"
import {
  POMODORO_MENU, pomodoroActive, pomodoroPanel, pomodoroTime, pomodoroTip,
} from "../../pomodoropill/PomodoroPanel"
import { fpsLabel } from "../../screenshot/model"
import type { MenuHost, Title } from "../menu/types"
import { DATE_MENU, datePanel } from "../modules/DatePanel"
import { PRIVACY_MENU, privacyModules, usedBy } from "../modules/Privacy"
import { page, setHolder, setPage } from "../quicksettings/cc"
import { ccMenu } from "../quicksettings/ccMenu"
import PowerPanel, { pageKeys } from "../quicksettings/PowerPanel"
import { flatSurface } from "../../common/GlassSurface"
import { clock, controlCenterIcon, cpuReading, glyph, iconAnd, memoryReading, privacy as privacyIcons, recording as recordingDot } from "./cornerParts"
import { modulePanel, panel } from "./panel"
import { ccHolder } from "./toggle"

// The corner of the menu bar: what is only there while active, the Control Center and the clock
// (bar.menubar).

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
      content: privacyIcons, opens: modulePanel(PRIVACY_MENU, privacyModules),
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
      content: () => iconAnd("timer", pomodoroTime),
      opens: modulePanel(POMODORO_MENU, () => pomodoroPanel(() => host.close())),
      visible: kept("pomodoro", pomodoroActive),
      tooltip: pomodoroTip,
    },
    {
      id: "media", look: "status", align: "right",
      content: () => glyph("music_note"), opens: modulePanel(MEDIA_MENU, media.modules, true),
      visible: media.current.as(Boolean),
      tooltip: media.controls.as((c) => c.track),
      onScroll: media.scroll,
      onMiddle: media.playPause,
    },
  ]
}

function controlCenter(status: Title[]): Title {
  setHolder(ccHolder) // before its first open: the logo menu opens the power page
  watchCaffeine()
  const menu = ccMenu(status)
  const keys = pageKeys()
  const power = panel({
    content: () => flatSurface(PowerPanel()),
    onKey: keys.press,
    onKeyUp: keys.release,
    onClose: () => {
      keys.clear()
      setPage("cc")
    },
  })
  return {
    id: "cc", look: "status", align: "right",
    content: controlCenterIcon,
    // read as it opens: togglePanel sets the page first
    get opens() {
      return page.peek() === "power" ? power : menu
    },
  }
}

function dateAndTime(host: MenuHost): Title {
  const { onVisible, content } = datePanel(() => host.close())
  return { id: "clock", look: "last", align: "right", content: clock, opens: modulePanel({ ...DATE_MENU, onVisible }, content) }
}

/** Control Center, date and time */
export const cornerTitles = (host: MenuHost, status: Title[]): Title[] => [controlCenter(status), dateAndTime(host)]
