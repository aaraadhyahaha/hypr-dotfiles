import AstalHyprland from "gi://AstalHyprland"
import { bars } from "../menubar/MenuBar"
import { page, setPage, type Holder, type Page } from "../quicksettings/cc"

/** Opens or closes a title's menu or panel on the focused monitor's bar. `at`: the Control Center or its power page. */
export function togglePanel(id: "cc" | "clock", at?: Page) {
  const name = AstalHyprland.get_default().focusedMonitor?.name
  const host = (bars.find((b) => b.connector === name) ?? bars[0])?.host
  if (!host) return
  if (host.openId.peek() === id && (!at || page.peek() === at)) return host.close()
  if (id !== "cc") return host.open(id)
  // closing goes back to the first page, so the page is set in between; the title reads it as it opens
  ccHolder.hide()
  setPage(at ?? "cc")
  host.open(id)
  if (host.openId.peek() !== id) setPage("cc")
}

/** the Control Center for whoever opens or closes it by name (quicksettings/cc.ts): on the focused monitor's bar */
export const ccHolder: Holder = {
  toggle: (p) => togglePanel("cc", p),
  hide: () => bars.forEach((b) => b.host.openId.peek() === "cc" && b.host.close()),
}
