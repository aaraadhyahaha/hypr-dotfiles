import { Gtk } from "ags/gtk4"
import { createState, For } from "ags"
import { execAsync } from "ags/process"
import { MOTION } from "../../common/motion"
import AstalHyprland from "gi://AstalHyprland"
import { onDesk } from "../../../service/desk"
import { slots, pruneUrgent, type Slot } from "./wsSlots"

const dispatch = (lua: string) => execAsync(["hyprctl", "dispatch", lua]).catch(console.error)

export default function Workspaces() {
  const hypr = AstalHyprland.get_default()
  const [urgent, setUrgent] = createState<ReadonlySet<number>>(new Set())
  const [state, setState] = createState<Slot[]>([])
  const [special, setSpecial] = createState(false)

  const refresh = () => {
    // the Desk (hypr/conf/desk.lua) is workspace 10: counting it would grow the pips to ten
    const ws = hypr.workspaces
      .filter((w) => w.name !== "desk")
      .map((w) => ({ id: w.id, clients: w.clients.length, name: w.name }))
    const focused = onDesk.get() ? 0 : (hypr.focusedWorkspace?.id ?? 1)
    // visiting a workspace clears its urgency; so does it losing all its windows
    const kept = pruneUrgent(urgent.get(), ws)
    kept.delete(focused)
    if (kept.size !== urgent.get().size) setUrgent(kept)
    setState(slots(ws, focused, urgent.get()))
    // only the scratchpad: the dock parks minimized windows on special:dockmin
    setSpecial(ws.some((w) => w.name === "special:magic" && w.clients > 0))
  }

  for (const sig of ["notify::workspaces", "notify::clients", "notify::focused-workspace", "client-moved"])
    hypr.connect(sig, refresh)
  const markUrgent = (client: AstalHyprland.Client) => {
    const id = client.workspace?.id
    if (!id || id < 0 || id === hypr.focusedWorkspace?.id) return
    setUrgent(new Set([...urgent.get(), id]))
    refresh()
  }
  // a new window can be urgent before Astal knows it (its own "urgent" signal then carries null):
  // keep the address until the window is added
  const early = new Set<string>()
  hypr.connect("event", (_, name: string, args: string) => {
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

  // ids keep their identity across refreshes, so <For> reuses buttons and the pip transition plays
  const ids = state.as((s) => s.map((x) => x.id))
  const cls = (id: number) =>
    state.as((s) => {
      const x = s.find((y) => y.id === id)
      return ["ws-btn", x?.active && "active", x?.occupied && "occupied", x?.urgent && "urgent"]
        .filter(Boolean)
        .join(" ")
    })

  let lastScroll = 0

  return (
    <box class="workspaces">
      <Gtk.EventControllerScroll
        flags={Gtk.EventControllerScrollFlags.VERTICAL}
        onScroll={(_, _dx, dy) => {
          const now = Date.now()
          if (dy === 0 || now - lastScroll < MOTION.fast) return
          lastScroll = now
          dispatch(`hl.dsp.focus({ workspace = "${dy > 0 ? "e+1" : "e-1"}" })`)
        }}
      />
      <For each={ids}>
        {(id) => (
          <button class={cls(id)} onClicked={() => dispatch(`hl.dsp.focus({ workspace = ${id} })`)}>
            <box class="pip" valign={Gtk.Align.CENTER} halign={Gtk.Align.CENTER} />
          </button>
        )}
      </For>
      <button
        class="ws-btn"
        visible={special}
        tooltipText="Scratchpad"
        onClicked={() => dispatch(`hl.dsp.workspace.toggle_special("magic")`)}
      >
        <box class="pip special" valign={Gtk.Align.CENTER} halign={Gtk.Align.CENTER} />
      </button>
    </box>
  )
}
