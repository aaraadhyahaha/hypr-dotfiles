// Pure side of "Assign to Workspace" and "Open at Login" (service.ts).

/** workspaces a window can be assigned to; 10 is the Desk */
export const ASSIGNABLE = [1, 2, 3, 4, 5, 6, 7, 8, 9]

// a class is whatever the app says: a tab or newline would break the file's lines
const clean = (c: string) => c !== "" && !/[\t\r\n]/.test(c)

/**
 * The window classes of an app, lowercase: those of its windows, plus the one its next window is
 * expected to have (StartupWMClass, else the desktop id), so the choice holds while it isn't running.
 */
export function classKeys(appKey: string, windowClasses: string[], wmClass: string | null): string[] {
  const expected = appKey.startsWith("class:") ? appKey.slice(6) : wmClass || appKey
  return [...new Set([...windowClasses, expected].map((c) => c.toLowerCase()).filter(clean))]
}

export function assignedTo(assign: Record<string, number>, classes: string[]): number | null {
  for (const c of classes) if (ASSIGNABLE.includes(assign[c])) return assign[c]
  return null
}

export function withAssign(assign: Record<string, number>, classes: string[], ws: number | null): Record<string, number> {
  const next = { ...assign }
  for (const c of classes) {
    if (ws === null) delete next[c]
    else next[c] = ws
  }
  return next
}

/** dock-assign.tsv, read by hypr/conf/dock.lua: `class<TAB>workspace` lines */
export function assignTsv(assign: Record<string, number>): string {
  return Object.keys(assign)
    .filter((c) => clean(c) && ASSIGNABLE.includes(assign[c]))
    .sort()
    .map((c) => `${c}\t${assign[c]}\n`)
    .join("")
}

/** the login items to launch: installed, and without a window already */
export function loginTargets(openAtLogin: string[], running: ReadonlySet<string>, installed: (key: string) => boolean): string[] {
  return openAtLogin.filter((k) => !running.has(k) && installed(k))
}
