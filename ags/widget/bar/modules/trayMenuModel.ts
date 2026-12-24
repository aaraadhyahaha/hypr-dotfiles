// Pure logic of the tray's menus (status/trayRows.ts): labels and separators.

// "_File" → "File", "a__b" → "a_b": dbusmenu labels mark their access key with an underscore
export const plainLabel = (label: string) => label.replace(/_(_?)/g, "$1").trim()

// "dbusmenu.12" → "12": an action's name inside its group
export const bareAction = (name: string) => name.slice(name.indexOf(".") + 1)

// separators only between rows: none at either end, never two in a row
export function tidy<T extends { kind: string }>(rows: T[]): T[] {
  const out: T[] = []
  for (const r of rows) {
    if (r.kind === "sep" && (out.length === 0 || out[out.length - 1].kind === "sep")) continue
    out.push(r)
  }
  if (out.length && out[out.length - 1].kind === "sep") out.pop()
  return out
}
