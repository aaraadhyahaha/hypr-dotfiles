import type { AppGroup, Item, Win } from "./types.ts"

/** keep the previous order, append newcomers, drop the gone: icons never jump around */
export function stableOrder(prev: string[], keys: string[]): string[] {
  const now = new Set(keys)
  const kept = prev.filter((k) => now.has(k))
  return [...kept, ...keys.filter((k) => !kept.includes(k))]
}

/** recently closed apps, newest first; pinned apps and unknown classes don't count */
export function pushRecent(recent: string[], key: string, pinned: string[], max = 3): string[] {
  if (key.startsWith("class:") || pinned.includes(key)) return recent
  return [key, ...recent.filter((k) => k !== key)].slice(0, max)
}

export type Compose = {
  pinned: string[]
  installed: ReadonlyMap<string, { name: string }>
  groups: AppGroup[]
  order: string[]
  recent: string[]
  showRecent: boolean
  minimized: Win[] // oldest first
  minimizeInto: "dock" | "app"
  stacks: string[]
  trash: { enabled: boolean; full: boolean }
}

export function composeItems(c: Compose): Item[] {
  const byKey = new Map(c.groups.map((g) => [g.key, g]))
  const idle = (key: string): AppGroup => ({ key, name: c.installed.get(key)?.name ?? key, desktopId: key, windows: [] })
  const app = (g: AppGroup, pinned: boolean, recent: boolean): Item => ({ kind: "app", key: g.key, app: g, pinned, recent })

  // a pinned app that was uninstalled stays in the config and comes back with it
  const pinned = c.pinned.filter((k) => c.installed.has(k)).map((k) => app(byKey.get(k) ?? idle(k), true, false))
  const unpinned = c.groups.filter((g) => !c.pinned.includes(g.key)).map((g) => g.key)
  const running = stableOrder(c.order, unpinned).map((k) => app(byKey.get(k)!, false, false))
  const recent = c.showRecent
    ? c.recent
        .filter((k) => !byKey.has(k) && !c.pinned.includes(k) && c.installed.has(k))
        .map((k) => app(idle(k), false, true))
    : []
  const right: Item[] = [
    ...(c.minimizeInto === "dock" ? c.minimized : []).map(
      (win): Item => ({ kind: "minimized", key: `min:${win.address}`, win }),
    ),
    ...c.stacks.map((path): Item => ({ kind: "stack", key: `stack:${path}`, path })),
    ...(c.trash.enabled ? [{ kind: "trash", key: "trash", full: c.trash.full } as Item] : []),
  ]

  const sections = ([["apps", [...pinned, ...running]], ["recent", recent], ["right", right]] as const).filter(
    ([, items]) => items.length > 0,
  )
  // a separator is named after the section it opens, so its key survives other sections coming and going
  return sections.flatMap(([name, items], i) =>
    i === 0 ? [...items] : [{ kind: "separator", key: `sep:${name}` } as Item, ...items],
  )
}
