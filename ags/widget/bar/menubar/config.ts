// The menu bar (bar.menubar). Sizes are logical px and match $mb-* in styles/_tokens.scss: the engine
// places and hit-tests with these, the styles draw with those.
export const MENUBAR = {
  // On: the flat menu bar. Off: the glass pills (Bar.tsx).
  enabled: true,
  height: 28,
  shade: 76, // how far down the shade behind the bar fades out
  edge: 4, // a menu keeps this far from the screen's sides
  row: 24,
  inset: 5, // a menu's padding: a submenu's first row lines up with the row that opened it
  subOverlap: 3, // a submenu covers this much of its parent's edge
  aimMs: 180, // how long the pointer may stall on its way to an open submenu
  typeMs: 700, // typed letters join into one search for this long
}
