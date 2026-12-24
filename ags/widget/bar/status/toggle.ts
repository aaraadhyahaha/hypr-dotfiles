import AstalHyprland from "gi://AstalHyprland"
import { bars } from "../menubar/MenuBar"
import { page, setPage, type Holder, type Page } from "../quicksettings/cc"

/** Opens or closes a title's panel on the focused monitor's bar. `at`: straight on that page of the Control Center. */
export function togglePanel(id: "cc" | "clock", at?: Page) {
  const name = AstalHyprland.get_default().focusedMonitor?.name
  const host = (bars.find((b) => b.connector === name) ?? bars[0])?.host
  if (!host) return
  if (host.openId.get() === id && (!at || page.get() === at)) return host.close()
  if (host.openId.get() !== id) host.open(id)
  // after it opened: an open one on another monitor closes first, which goes back to the first page
  if (at && host.openId.get() === id) setPage(at)
}

/** the Control Center for whoever opens or closes it by name (quicksettings/cc.ts): on the focused monitor's bar */
export const ccHolder: Holder = {
  shown: () => bars.some((b) => b.host.openId.peek() === "cc"),
  show: () => togglePanel("cc"),
  hide: () => bars.forEach((b) => b.host.openId.peek() === "cc" && b.host.close()),
}
