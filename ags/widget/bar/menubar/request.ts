import { timeout } from "ags/time"
import AstalHyprland from "gi://AstalHyprland"
import { focusMode, setFocusMode } from "../../../service/focusMode"
import { LAYER_GONE } from "../../common/motion"
import { hideClock } from "../modules/Clock"
import { bars, type LiveBar } from "./MenuBar"

const USAGE = "usage: menubar toggle | open <title id> | close | state | clock hide|show"

function focusedBar(): LiveBar | undefined {
  const name = AstalHyprland.get_default().focusedMonitor?.name
  return bars.find((b) => b.connector === name) ?? bars[0]
}

// a menu hangs from the bar: leave focus mode first, and give the bar time to be on screen again
function withBar(open: () => string): string {
  if (!focusMode.get()) return open()
  setFocusMode(false)
  timeout(LAYER_GONE, open)
  return "ok"
}

/** `ags request menubar toggle | open <title id> | close | state | clock hide|show`, on the focused monitor's bar */
export function menubarRequest(argv: string[]): string {
  const bar = focusedBar()
  if (!bar) return "error: no menu bar"
  const { host } = bar
  const has = (id: string) => bar.titles().some((t) => t.id === id)

  switch (argv[0]) {
    case "toggle":
      if (host.openId.get() !== null) {
        host.close()
        return "ok"
      }
      return withBar(() => {
        const id = ["app", "logo"].find(has)
        if (!id) return "error: no titles on the bar"
        host.open(id, "keys")
        return "ok"
      })
    case "open": {
      const id = argv[1]
      if (!id) return USAGE
      return withBar(() => {
        if (!has(id)) return `error: "${id}" is not on the bar (${bar.titles().map((t) => t.id).join(", ")})`
        host.open(id)
        return "ok"
      })
    }
    case "close":
      host.close()
      return "ok"
    case "state":
      return JSON.stringify({ open: host.openId.get(), titles: bar.titles(), shade: bar.shade() })
    case "clock": // hide: "ok" only where there is a clock on screen to land on
      hideClock(argv[1] === "hide" && !focusMode.get())
      return argv[1] === "hide" && focusMode.get() ? "error: the bar is hidden" : "ok"
    default:
      return USAGE
  }
}
