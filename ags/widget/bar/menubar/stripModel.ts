// Which titles fit on the left of the menu bar. Pure (no GTK) so it can be unit tested.

/** Plain menu titles drop from the end until the rest fits `room`; `keep` ones (logo, app name) stay. */
export function fitTitles(titles: { width: number; keep: boolean }[], room: number): boolean[] {
  const shown = titles.map(() => true)
  let total = titles.reduce((sum, t) => sum + t.width, 0)
  for (let i = titles.length - 1; i >= 0 && total > room; i--) {
    if (titles[i].keep) continue
    shown[i] = false
    total -= titles[i].width
  }
  return shown
}
