import { config, update } from "./store.ts"
import { DEFAULTS, type DockConfig } from "./configModel.ts"

const USAGE = "usage: dock state | config get | config set <key> <json>"

// `ags request dock <args>`
export function dockRequest(args: string[]): string {
  const [cmd, sub, key, ...rest] = args
  const c = config.get()
  if (cmd === "state")
    return JSON.stringify({ enabled: c.enabled, mode: c.mode, position: c.position, iconSize: c.iconSize })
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
