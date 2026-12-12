/** where the dragged icon would land: how many of the other icons' centres it has passed */
export const dropIndex = (centres: number[], pointer: number) => centres.filter((c) => c < pointer).length

/** `key` at `index` among the other entries (adds it if it was not there) */
export function placeAt(list: string[], key: string, index: number): string[] {
  const others = list.filter((k) => k !== key)
  const i = Math.max(0, Math.min(index, others.length))
  return [...others.slice(0, i), key, ...others.slice(i)]
}

/** dragged this far off the dock, letting go removes a pinned icon */
export const isRemoval = (away: number, iconSize: number) => away > iconSize * 1.5
