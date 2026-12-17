import type { Stack } from "./configModel.ts"

// What dropping something on the dock does. Pure: the controller reads the GTK payload into these
// shapes and acts on the plan.

/** the launcher's app rows offer `ags-app:<desktop id>` under their own mime type */
export const APP_DRAG_PREFIX = "ags-app:"

/**
 * The mime type of a launcher app drag. Not `text/plain`: a terminal or a text field would take
 * the text, and only the dock knows this type.
 */
export const APP_MIME = "application/x-ags-app"

/**
 * How many app drops the dock has taken. The launcher stores `n` when its drag begins and compares
 * when it ends (`dropTaken`): under Hyprland a drag's own cancel flag does not say whether a drop
 * was taken (seen in the lab: set after a pin, clear after a release over nothing).
 * Lives here, not in service.ts, so the launcher can read it without loading the dock service.
 */
export const appDrop = { n: 0 }

/** the dock took an app drop */
export const takeAppDrop = () => ++appDrop.n

/** did the dock take an app drop since the count was `before`? */
export const dropTaken = (before: number) => appDrop.n !== before

const DESKTOP = ".desktop"

/** the dock's key for `id` (the desktop id without ".desktop"), or null if it can't be one */
function keyOf(id: string): string | null {
  const key = id.endsWith(DESKTOP) ? id.slice(0, -DESKTOP.length) : id
  return key !== "" && !/[\s/]/.test(key) ? key : null
}

/** the app named by `ags-app:<id>` text, or null for any other text */
export function appFromText(text: string): string | null {
  return text.startsWith(APP_DRAG_PREFIX) ? keyOf(text.slice(APP_DRAG_PREFIX.length).trim()) : null
}

/** the app of a dropped `.desktop` file (its file name is the desktop id), or null */
export function appFromPath(path: string): string | null {
  const name = path.slice(path.lastIndexOf("/") + 1)
  return name.endsWith(DESKTOP) ? keyOf(name) : null
}

/** what was dragged in: apps to pin, or plain files and folders */
export type Payload = { apps: string[]; files: number; folders: number }

export type Entry = { path: string; dir: boolean }

export function fromEntries(entries: Entry[]): Payload {
  const apps = entries.map((e) => (e.dir ? null : appFromPath(e.path)))
  if (entries.length && apps.every((a) => a !== null)) return { apps: [...new Set(apps as string[])], files: 0, folders: 0 }
  return { apps: [], files: entries.filter((e) => !e.dir).length, folders: entries.filter((e) => e.dir).length }
}

export function fromText(text: string): Payload | null {
  const app = appFromText(text)
  return app ? { apps: [app], files: 0, folders: 0 } : null
}

/**
 * The payload without the apps that aren't installed: a `.desktop` file that isn't in an applications
 * folder can't be pinned, so it must not show a placeholder only to be refused at the drop.
 */
export function installedOnly(p: Payload | null, isInstalled: (key: string) => boolean): Payload | null {
  if (!p || !p.apps.length) return p
  return { ...p, apps: p.apps.filter(isInstalled) }
}

/** what is under the pointer: `right` is "right of the separator that opens the stacks and trash" */
export type Over = { kind: "app" | "minimized" | "stack" | "trash" | "separator" | null; canOpen: boolean; right: boolean }

export type Plan = "pin" | "open" | "stack" | "trash" | "none"

export function planDrop(p: Payload | null, over: Over): Plan {
  if (!p) return "none"
  if (p.apps.length) return "pin"
  if (p.files + p.folders === 0) return "none"
  if (over.kind === "trash") return "trash" // highlighted only: the trash feature performs it
  if (over.kind === "app") return over.canOpen ? "open" : "none"
  if (over.right && p.files === 0) return "stack"
  return "none"
}

export const expand = (p: string, home: string) => (p === "~" || p.startsWith("~/") ? home + p.slice(1) : p)
export const trim = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p)

/** `stacks` plus the folders not already in it (`~` and trailing slashes don't make a folder new) */
export function addStacks(stacks: Stack[], paths: string[], home: string): Stack[] {
  const have = new Set(stacks.map((s) => trim(expand(s.path, home))))
  const next = [...stacks]
  for (const p of paths) {
    const path = trim(p)
    if (!path || have.has(path)) continue
    have.add(path)
    next.push({ path, view: "grid", sort: "modified" })
  }
  return next.length === stacks.length ? stacks : next
}
