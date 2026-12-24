// Which newly installed apps should open as a floating window: small settings utilities. Pure.

export type DesktopEntry = {
  id: string // desktop file id, with or without ".desktop"
  wmClass?: string | null
  categories?: string | null // "GTK;Settings;"
  terminal?: boolean
}

const SETTINGS = ["Settings", "HardwareSettings"]
const BIG = ["TerminalEmulator", "Development", "Office", "Game"]

export function floatsByDefault(entry: DesktopEntry): boolean {
  const categories = (entry.categories ?? "").split(";")
  return !entry.terminal && categories.some((c) => SETTINGS.includes(c)) && !categories.some((c) => BIG.includes(c))
}

export const windowClass = (entry: DesktopEntry) => entry.wmClass || entry.id.replace(/\.desktop$/, "")

/** the classes a Hyprland rules file names: `class = "^(a|b)$"`; patterns such as ".*" name none */
export function namedClasses(lua: string): Set<string> {
  const named = new Set<string>()
  for (const [, pattern] of lua.matchAll(/\bclass\s*=\s*"([^"]*)"/g)) {
    const names = pattern.replace(/^\^/, "").replace(/\$$/, "").replace(/^\((.*)\)$/, "$1")
    for (const name of names.split("|")) {
      const literal = name.replace(/\\\\(.)/g, "$1")
      if (literal) named.add(literal)
    }
  }
  return named
}

/** the data file hypr/conf/apps.lua reads: one window class per line, sorted */
export function floatData(entries: DesktopEntry[], named: ReadonlySet<string>): string {
  const classes = new Set(entries.filter(floatsByDefault).map(windowClass))
  return [...classes]
    .filter((c) => !named.has(c))
    .sort()
    .map((c) => `${c}\n`)
    .join("")
}
