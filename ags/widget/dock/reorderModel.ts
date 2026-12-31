import { evenSize, ICON_MAX, ICON_MIN } from "./configModel.ts"
import { clamp } from "../../service/values.ts"

/** a press has to move this far before it is a drag */
export const DRAG_SLOP = 8

/** where the dragged icon would land: how many of the other icons' centres it has passed */
export const dropIndex = (centres: number[], pointer: number) => centres.filter((c) => c < pointer).length

/** `key` at `index` among the other entries (adds it if it was not there) */
export function placeAt(list: string[], key: string, index: number): string[] {
  const others = list.filter((k) => k !== key)
  const i = clamp(index, 0, others.length)
  return [...others.slice(0, i), key, ...others.slice(i)]
}

/** dragged this far off the dock, letting go removes a pinned icon */
export const isRemoval = (away: number, iconSize: number) => away > iconSize * 1.5

/** only a pinned app can be removed by dragging it off: a running unpinned one slides back, a `class:` one can't be pinned */
export const isRemovable = (key: string, pinned: readonly string[]) => !key.startsWith("class:") && pinned.includes(key)

/**
 * `pinned` after dropping `key` at `index` among the other icons of the apps section (`apps`: the
 * keys in shown order, `key` included). The dragged app and every unpinned app left of it become
 * pinned, in shown order; the unpinned apps to its right stay unpinned. `class:` apps can't be pinned:
 * null means it snaps back. Pinned apps that are not shown (uninstalled) keep their place.
 */
export function pinnedAfterDrop(pinned: string[], apps: string[], key: string, index: number): string[] | null {
  if (key.startsWith("class:")) return null
  const isPinned = new Set(pinned)
  const others = apps.filter((k) => k !== key)
  const at = clamp(index, 0, others.length)
  const before = others.slice(0, at).filter((k) => isPinned.has(k) || !k.startsWith("class:"))
  const after = others.slice(at).filter((k) => isPinned.has(k))
  const next = placeAt([...before, ...after], key, before.length)
  const shown = new Set(apps)
  pinned.forEach((k, n) => {
    if (shown.has(k)) return
    let i = 0
    for (let j = n - 1; j >= 0; j--) {
      const p = next.indexOf(pinned[j])
      if (p >= 0) {
        i = p + 1
        break
      }
    }
    next.splice(i, 0, k)
  })
  return next
}

export type Place = { item: number } | { gap: number }

/**
 * The row while an icon is dragged. `section[i]`: input i is an icon that can be dragged (it counts
 * toward drop indices); `skip`: the dragged input, which has left the row; `gaps[g]`: the drop index
 * of placeholder g. Inputs outside the section (the separator, icons still leaving) keep their place.
 */
export function placeGaps(section: boolean[], skip: number, gaps: number[]): Place[] {
  const out: Place[] = []
  const done = new Set<number>()
  let count = 0
  const flush = () =>
    gaps.forEach((at, g) => {
      if (at <= count && !done.has(g)) {
        done.add(g)
        out.push({ gap: g })
      }
    })
  section.forEach((inSection, i) => {
    if (i === skip) return
    flush()
    out.push({ item: i })
    if (inSection) count++
  })
  count = Infinity
  flush()
  return out
}

/** the icon size for a drag that moved `outward` px away from the screen edge (negative: toward it) */
export const resizedSize = (start: number, outward: number) =>
  evenSize(clamp(start + outward, ICON_MIN, ICON_MAX))
