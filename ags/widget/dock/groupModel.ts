import { cleanName, matchApp } from "../common/appIconModel.ts"
import type { AppGroup } from "./types.ts"

/** the dock's own hidden workspace; never the user's scratchpad (special:magic) */
export const MIN_WORKSPACE = "special:dockmin"

export type RawClient = {
  address: string
  class: string
  initialClass: string
  title: string
  workspaceName: string
  workspaceId: number
  focusHistory: number
  mapped: boolean
}

export type AppInfo = { id: string; name: string; wmClass?: string | null; exec?: string | null }

export const appId = (id: string) => id.replace(/\.desktop$/, "")

export function identify(c: { class: string; initialClass: string }, apps: AppInfo[]) {
  // classes only: matching on the title would file a window under whatever it happens to show
  const app = matchApp([c.initialClass, c.class], apps)
  if (app) return { key: appId(app.id), desktopId: appId(app.id), name: cleanName(app.name, app.id) }
  const cls = c.class || c.initialClass
  return { key: `class:${cls.toLowerCase()}`, desktopId: null, name: cls }
}

export function groupWindows(clients: RawClient[], apps: AppInfo[], urgent: ReadonlySet<string> = new Set()): AppGroup[] {
  const groups = new Map<string, AppGroup>()
  for (const c of clients) {
    if (!c.mapped || !(c.class || c.initialClass)) continue
    const { key, desktopId, name } = identify(c, apps)
    let g = groups.get(key)
    if (!g) groups.set(key, (g = { key, desktopId, name, windows: [] }))
    g.windows.push({
      address: c.address,
      appKey: key,
      title: c.title,
      workspace: c.workspaceName,
      workspaceId: c.workspaceId,
      focusHistory: c.focusHistory,
      urgent: urgent.has(c.address),
      minimized: c.workspaceName === MIN_WORKSPACE,
    })
  }
  for (const g of groups.values()) g.windows.sort((a, b) => a.focusHistory - b.focusHistory)
  return [...groups.values()]
}
