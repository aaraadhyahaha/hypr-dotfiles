import GLib from "gi://GLib"
import AstalHyprland from "gi://AstalHyprland"
import { createState } from "ags"
import type { MenuHost } from "../menu/types"
import { batchStill } from "../../dock/minimize.ts"
import { items } from "../../dock/service.ts"
import { appName } from "../../common/appIcon"
import { focusAfter, menusFor, sendable, type AppMenus, type Focus } from "./appMenuModel.ts"

// The window the left side of the bar is about, and how its menus reach it (bar.menus).

const SETTLE = 120 // ms without a focused window before the titles go: between two windows there may be none
const hypr = AstalHyprland.get_default()
const hosts: MenuHost[] = []
const bare = (address: string) => address.replace(/^0x/, "")

export type Target = Focus & { app: AppMenus }
const [target, setTarget] = createState<Target | null>(null)
export { target }

export const clientOf = (address: string) => hypr.get_client(bare(address))

/** an app's menus by class and title, with its installed name; the dock knows apps that have only a group */
export function appOf(address: string, cls: string, title: string): AppMenus {
  const group = items.peek().find((i) => i.kind === "app" && i.app.windows.some((w) => bare(w.address) === bare(address)))
  return menusFor(cls, title, appName(cls) ?? (group?.kind === "app" ? group.app.name : null))
}

let settling = 0
let watched: { client: AstalHyprland.Client; ids: number[] } | null = null

function read(settled: boolean) {
  // a menu has the keyboard: whatever Hyprland says now is about that, and its rows are about this window
  if (hosts.some((h) => h.openId.peek() !== null)) return
  const c = hypr.focusedClient
  if (c !== (watched?.client ?? null)) {
    watched?.ids.forEach((id) => watched!.client.disconnect(id))
    watched = c && { client: c, ids: (["notify::class", "notify::title"] as const).map((s) => c.connect(s, () => read(false))) }
  }
  const last = target.peek()
  const there = last && clientOf(last.address)
  const now = c?.address ? { address: `0x${bare(c.address)}`, cls: c.class ?? "", title: c.title ?? "" } : null
  const next = focusAfter(now, last, !!there && there.workspace?.id === hypr.focusedWorkspace?.id)
  if (settling) GLib.source_remove(settling)
  settling = 0
  if (!next && last && !settled) {
    settling = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SETTLE, () => {
      settling = 0
      read(true)
      return GLib.SOURCE_REMOVE
    })
    return
  }
  if (next === last) return
  setTarget(next && { ...next, app: appOf(next.address, next.cls, next.title) })
}

let started = false
export function follow(host: MenuHost) {
  hosts.push(host)
  host.openId.subscribe(() => read(false))
  if (started) return
  started = true
  hypr.connect("notify::focused-client", () => read(false))
  hypr.connect("notify::focused-workspace", () => read(false))
  hypr.connect("client-removed", () => read(false))
  hypr.connect("client-moved", () => read(false))
  read(true)
}

/**
 * Give the window the focus and run dispatchers on it, in one batch. The focus is needed: once a menu is
 * gone, Hyprland may focus the window under the pointer, and what a shortcut opens wants the keyboard.
 */
export const onWindow = (address: string, ...lua: string[]) => {
  if (!clientOf(address)) return // closed while its menu was open
  batchStill([`hl.dsp.focus({ window = "address:${address}" })`, ...lua].map((l) => `dispatch ${l}`)).catch(console.error)
}

/** what Super+V does, its remembered size and place too (toggle_float in hypr/conf/binds.lua) */
export const toggleFloating = (address: string) => {
  if (!clientOf(address)) return
  batchStill([`dispatch hl.dsp.focus({ window = "address:${address}" })`, `eval toggle_float("${address}")`]).catch(console.error)
}

export function sendKey(address: string, shortcut: string) {
  const k = sendable(shortcut)
  if (k) onWindow(address, `hl.dsp.send_shortcut({ mods = "${k.mods}", key = "${k.key}", window = "address:${address}" })`)
}
