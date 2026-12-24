import type { Shortcut } from "./types"

// "C S T" → its parts, and the macOS symbols a menu shows for them. The app menus send the same string as keys.

export type Mod = "C" | "S" | "A" | "W"
const SYMBOL: Record<Mod, string> = { C: "⌃", S: "⇧", A: "⌥", W: "⌘" }

/** null when it isn't a shortcut: empty, or something before the key that is no modifier */
export function parseKey(s: Shortcut): { mods: Mod[]; key: string } | null {
  const parts = s.split(" ").filter(Boolean)
  const key = parts.pop()
  if (key === undefined || parts.some((p) => !(p in SYMBOL))) return null
  return { mods: parts as Mod[], key }
}

/** "C S T" → "⌃ ⇧ T". What can't be read is shown as it is, so a typo is seen */
export function keyText(s: Shortcut | undefined): string {
  if (!s) return ""
  const k = parseKey(s)
  return k ? [...k.mods.map((m) => SYMBOL[m]), k.key].join(" ") : s
}
