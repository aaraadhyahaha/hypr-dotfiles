import { createState } from "ags"
import AstalHyprland from "gi://AstalHyprland"
import { onDesk } from "../../../service/desk"
import { hyprDispatch } from "../../../service/hypr"
import { slots, pruneUrgent, type Slot } from "../modules/wsSlots"

// The workspaces as the bar shows them, one state for every monitor's bar (bar.menubar).

const hypr = AstalHyprland.get_default()
const [spaces, setSpaces] = createState<Slot[]>([])
const [scratchpad, setScratchpad] = createState(false)
export { spaces, scratchpad }

let urgent: ReadonlySet<number> = new Set()
let shown = ""

function refresh() {
  // the Desk (hypr/conf/desk.lua) is workspace 10: counting it would grow the pips to ten
  const ws = hypr.workspaces
    .filter((w) => w.name !== "desk")
    .map((w) => ({ id: w.id, clients: w.clients.length, name: w.name }))
  const focused = onDesk.get() ? 0 : (hypr.focusedWorkspace?.id ?? 1)
  // visiting a workspace clears its urgency; so does it losing all its windows
  const kept = pruneUrgent(urgent, ws)
  kept.delete(focused)
  urgent = kept
  const next = slots(ws, focused, urgent)
  // windows come and go far more often than a pip changes: the bar draws nothing then
  const key = JSON.stringify(next.map((s) => [s.id, s.active, s.occupied, s.urgent]))
  if (key !== shown) {
    shown = key
    setSpaces(next)
  }
  // only the scratchpad: the dock parks minimized windows on special:dockmin
  setScratchpad(ws.some((w) => w.name === "special:magic" && w.clients > 0))
}

function markUrgent(client: AstalHyprland.Client) {
  const id = client.workspace?.id
  if (!id || id < 0 || id === hypr.focusedWorkspace?.id) return
  urgent = new Set([...urgent, id])
  refresh()
}

for (const sig of ["notify::workspaces", "notify::clients", "notify::focused-workspace", "client-moved"] as const)
  hypr.connect(sig, refresh)
// a new window can be urgent before Astal knows it (its own "urgent" signal then carries null):
// keep the address until the window is added
const early = new Set<string>()
// Hyprland's raw events
hypr.connect("event", (_: unknown, name: string, args: string) => {
  const address = args.replace(/^0x/, "")
  if (name === "closewindow") early.delete(address)
  if (name !== "urgent") return
  const client = hypr.get_client(address)
  if (client) markUrgent(client)
  else early.add(address)
})
hypr.connect("client-added", (_, client: AstalHyprland.Client) => {
  if (early.delete(client.address.replace(/^0x/, ""))) markUrgent(client)
})
refresh()

export const focusSpace = (to: string) => hyprDispatch(`hl.dsp.focus({ workspace = "${to}" })`, ["workspace", to])
export const toggleScratchpad = () =>
  hyprDispatch(`hl.dsp.workspace.toggle_special("magic")`, ["togglespecialworkspace", "magic"])
