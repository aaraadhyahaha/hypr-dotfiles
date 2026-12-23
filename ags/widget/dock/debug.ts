import { config, update } from "./store.ts"
import { activeAddress, hideApp, items, minimize, restoreNewest } from "./service.ts"
import { dockActivate, dockCount, dockFocus, dockMenu, dockSnapshot, dockStats, dockPointer, dockPreviews, dockStack } from "./Dock"
import { audio } from "./audio.ts"
import { visibilityRequest } from "./visibility.ts"
import { trashCount } from "./trash.ts"
import { effectStats, holdEffect } from "./Effect.ts"
import { DEFAULTS, type DockConfig } from "./configModel.ts"

const USAGE = "usage: dock state | config get | config set <key> <json> | stats | show | hide | toggle | hiding | focus | activate <n> | minimize | restore | hide-app | debug pointer <x> <y>|off | debug menu <key>|settings | debug previews <key> | debug stack <path> | debug effect <t>|off"

// `ags request dock <args>`
export function dockRequest(args: string[]): string {
  const [cmd, sub, key, ...rest] = args
  const c = config.get()
  if (cmd === "state") {
    const snap = dockSnapshot()
    let seps = 0
    // items still animating out are in the frame but no longer in the list
    const rows = items.get().map((i) => ({
      key: i.key,
      kind: i.kind as string,
      pinned: i.kind === "app" && i.pinned,
      windows: i.kind === "app" ? i.app.windows.length : 0,
    }))
    for (const x of snap?.icons ?? []) {
      if (!rows.some((i) => i.key === x.key)) rows.push({ key: x.key, kind: "leaving", pinned: false, windows: 0 })
    }
    return JSON.stringify({
      enabled: c.enabled,
      mode: c.mode,
      position: c.position,
      iconSize: c.iconSize,
      docks: dockCount(), // one dock window per monitor shown on
      visible: snap?.visible ?? false,
      trash: trashCount.get(), // items in the Trash
      label: snap?.label ?? null, // the name, or what a drop would do
      lid: snap?.lid ?? 0, // the Trash's lid, 0 shut .. 1 open
      items: rows.map((i) => {
        const icon = snap?.icons.find((x) => x.key === i.key)
        const sep = i.kind === "separator" ? snap?.separators[seps++] : undefined
        const r = icon?.rect ?? sep
        return {
          key: i.key,
          kind: i.kind,
          pinned: i.pinned,
          windows: i.windows,
          x: r?.x ?? null,
          y: r?.y ?? null,
          w: r?.w ?? null,
          h: r?.h ?? null,
          scale: icon?.scale ?? 1,
          presence: icon?.presence ?? (r ? 1 : 0),
          badge: icon?.badge ?? null,
          progress: icon?.progress ?? null,
          audio: audio.get()[i.key] ?? null,
        }
      }),
    })
  }
  if (cmd === "show" || cmd === "hide" || cmd === "toggle" || cmd === "hiding") return visibilityRequest(cmd)
  if (cmd === "focus") return dockFocus()
  if (cmd === "activate") return dockActivate(sub ?? "") ? "ok" : "error: no such app"
  if (cmd === "minimize" || cmd === "hide-app") {
    const a = activeAddress.get()
    const app = items.get().flatMap((i) => (i.kind === "app" && i.app.windows.some((w) => w.address === a) ? [i.app] : []))[0]
    if (!c.enabled) return "error: the dock is off"
    if (!a || !app) return "error: no window in focus"
    ;(cmd === "minimize" ? minimize(a) : hideApp(app.key)).catch(console.error)
    return "ok"
  }
  if (cmd === "restore") return restoreNewest() ? "ok" : "error: nothing is minimized"
  if (cmd === "stats") return JSON.stringify({ ...dockStats(), effect: effectStats() })
  if (cmd === "debug" && sub === "pointer") {
    const at = key === "off" ? null : { x: Number(key), y: Number(rest[0]) }
    if (at && (!Number.isFinite(at.x) || !Number.isFinite(at.y))) return `error: ${USAGE}`
    return dockPointer(at) ? "ok" : "error: no dock"
  }
  if (cmd === "debug" && sub === "menu") {
    if (!key) return `error: ${USAGE}`
    return dockMenu(key) ? "ok" : "error: no such icon on screen"
  }
  if (cmd === "debug" && sub === "previews") {
    if (!key) return `error: ${USAGE}`
    return dockPreviews(key) ? "ok" : "error: no such running app on screen"
  }
  if (cmd === "debug" && sub === "stack") {
    if (!key) return `error: ${USAGE}`
    return dockStack([key, ...rest].join(" ")) ? "ok" : "error: no such stack on screen"
  }
  if (cmd === "debug" && sub === "effect") {
    const t = key === "off" ? null : Number(key)
    if (t !== null && !(key && t >= 0 && t <= 1)) return `error: ${USAGE}`
    holdEffect(t)
    return "ok"
  }
  if (cmd === "config" && sub === "get") return JSON.stringify(c)
  if (cmd === "config" && sub === "set") {
    if (!key || !rest.length) return `error: ${USAGE}`
    if (!(key in DEFAULTS)) return `error: unknown key ${key}`
    let value: unknown
    try {
      value = JSON.parse(rest.join(" "))
    } catch {
      return `error: bad JSON for ${key}`
    }
    update({ [key]: value } as Partial<DockConfig>)
    return "ok"
  }
  return USAGE
}
