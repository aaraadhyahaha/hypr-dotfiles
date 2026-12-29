// Tray icons drawn by hand for the bar (bar.tray), by the app's name in lower case. Shaded tiles smear when a glyph
// is taken out of them (trayGlyphModel.ts), so an app that is often on the bar gets a drawing of its own here.
// SVG path data on a MARK_BOX square, filled even-odd: solid shapes with gaps, like Pane Symbols.

export const MARK_BOX = 17

const MARKS: Record<string, string> = {
  // the tile, two ticks cut out of it
  todoist:
    "M4.4 1H12.6A3.4 3.4 0 0 1 16 4.4V12.6A3.4 3.4 0 0 1 12.6 16H4.4A3.4 3.4 0 0 1 1 12.6V4.4A3.4 3.4 0 0 1 4.4 1Z" +
    "M1 4.9L6 7.74L13.63 3.35L14.37 4.65L6 9.46L1 6.63Z" +
    "M1 8.9L6 11.74L13.63 7.35L14.37 8.65L6 13.46L1 10.63Z",
  // a playhead between two clips
  continuum:
    "M3.6 .9H8A.6 .6 0 0 1 8.6 1.5V3.2L6.8 5.1V15.6A1 1 0 0 1 4.8 15.6V5.1L3 3.2V1.5A.6 .6 0 0 1 3.6 .9Z" +
    "M1.9 6.8H3.5V13.8H1.9A1.4 1.4 0 0 1 .5 12.4V8.2A1.4 1.4 0 0 1 1.9 6.8Z" +
    "M8.1 6.8H15.1A1.4 1.4 0 0 1 16.5 8.2V12.4A1.4 1.4 0 0 1 15.1 13.8H8.1Z",
}

/** The first of these names that has a drawing, else null. */
export function trayMark(...names: (string | null | undefined)[]): string | null {
  for (const name of names) {
    const key = name?.trim().toLowerCase()
    if (key && Object.hasOwn(MARKS, key)) return MARKS[key]
  }
  return null
}
