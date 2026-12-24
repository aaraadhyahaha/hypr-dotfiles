import { toggleFocusMode } from "../../../service/focusMode"
import { focusWindow, minimize, windows } from "../../dock/service.ts"
import { config } from "../../dock/store.ts"
import { toggleOverview } from "../../overview/Overview"
import type { Menu, Row } from "../menu/types"
import { clip } from "./appMenuModel.ts"
import { appOf, clientOf, onWindow, target, toggleFloating } from "./target.ts"

const WORKSPACES = [1, 2, 3, 4, 5]

/** the windows that share these menus, the last used first. Titles are Hyprland's: the dock's list doesn't follow them */
export function windowsOf(appId: string) {
  return windows.peek()
    .map((w) => ({ ...w, title: clientOf(w.address)?.title || w.title }))
    .filter((w) => appOf(w.address, w.class, w.title).id === appId)
    .sort((a, b) => a.focusHistory - b.focusHistory)
}

function rows(): Row[] {
  const t = target.peek()
  if (!t) return []
  const { address } = t
  const win = windows.peek().find((w) => w.address === address)
  const lua = `window = "address:${address}"`
  const here = clientOf(address)?.workspace?.id
  const list = windowsOf(t.app.id)
  return [
    { kind: "item", icon: "minimize", text: "Minimize", key: "W H", off: !config.peek().enabled, act: () => void minimize(address).catch(console.error) },
    { kind: "item", icon: "fullscreen", text: "Hide Bar and Dock", key: "W F", act: toggleFocusMode },
    { kind: "item", icon: "select_window", text: "Toggle Floating", key: "W V", act: () => toggleFloating(address) },
    // the layout splits tiles only
    { kind: "item", icon: "splitscreen", text: "Switch Split Direction", key: "W J", off: !!win?.floating, act: () => onWindow(address, `hl.dsp.layout("togglesplit")`) },
    { kind: "sep" },
    {
      kind: "item", icon: "move_item", text: "Move to Workspace",
      sub: () => WORKSPACES.map((n): Row => ({
        kind: "item", text: `Workspace ${n}`, key: `W S ${n}`, off: n === here,
        act: () => onWindow(address, `hl.dsp.window.move({ workspace = "${n}", ${lua} })`),
      })),
    },
    { kind: "item", icon: "grid_view", text: "Show All Windows", key: "W Tab", act: () => void toggleOverview() },
    { kind: "sep" },
    ...list.map((w): Row => ({
      kind: "item", id: w.address, text: clip(w.title || t.app.name), on: w.address === address, act: () => focusWindow(w.address),
    })),
    ...(list.length ? [{ kind: "sep" } as Row] : []),
    { kind: "item", icon: "close", text: "Close Window", key: "W C", act: () => onWindow(address, `hl.dsp.window.close({ ${lua} })`) },
  ]
}

export const windowMenu: Menu = { kind: "menu", rows, watch: (changed) => windows.subscribe(changed) }
