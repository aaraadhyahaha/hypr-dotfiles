import type AstalNotifd from "gi://AstalNotifd"
import { appKeyOf, focusWindow, items } from "../dock/service.ts"

// What a click on a notification does: the app's own "default" action, and its window comes forward.
// Hyprland doesn't let an app take the focus by itself, so the action alone would only mark it urgent.

const defaultOf = (n: AstalNotifd.Notification) => n.actions.find((a) => a.id === "default")

/** the sender's window that was used last */
function windowOf(n: AstalNotifd.Notification): string | null {
  const key = appKeyOf([n.desktopEntry, n.appName])
  const app = key && items.peek().find((i) => i.kind === "app" && i.app.key === key)
  if (!app || app.kind !== "app") return null
  return [...app.app.windows].sort((a, b) => a.focusHistory - b.focusHistory)[0]?.address ?? null
}

export const canOpen = (n: AstalNotifd.Notification) => !!defaultOf(n) || windowOf(n) !== null

/** Opens it and takes it off the list. false: it has nothing to open */
export function openNotification(n: AstalNotifd.Notification): boolean {
  const action = defaultOf(n), window = windowOf(n)
  if (!action && !window) return false
  if (window) focusWindow(window)
  if (action) n.invoke(action.id)
  n.dismiss()
  return true
}
