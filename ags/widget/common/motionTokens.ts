// The one place to change the shell's speed and feel (DESIGN.md › Motion).
// After editing, run `npm run motion`: it regenerates styles/_motion.scss and
// ~/.config/hypr/conf/motion.lua; widget/common/motion.ts imports this file directly.
// Then reload Hyprland (`hyprctl reload`) and AGS.

// durations in ms, shared by AGS (MOTION.*, $dur-*) and Hyprland's layer and popup fades
export const DURATIONS = {
  fast: 90, // hover, press, colour
  base: 160, // routine state change ($dur)
  enter: 320, // surfaces arriving; Hyprland slides and fades shell layers in over the same time
  exit: 200, // surfaces leaving; Hyprland slides and fades shell layers out over the same time
  slide: 320, // toasts arriving from the screen edge
}

// durations in ms that only Hyprland uses (its windows, not the shell)
export const COMPOSITOR = {
  window: 320, // windowsIn, windowsMove
  workspace: 320, // workspace slide
}

// cubic-bezier(x1, y1, x2, y2), shared by AGS (EASE.*, $ease-*) and Hyprland's curves
export const CURVES = {
  standard: [0.25, 0.1, 0.25, 1], // state changes ($ease, Hyprland "ease")
  out: [0.32, 0.72, 0, 1], // arrivals: a sheet's glide, even over long travel, with a soft stop
  in: [0.4, 0, 1, 1], // departures
  pop: [0.34, 1.36, 0.64, 1], // menus blooming open: a small overshoot past rest, then settle
} satisfies Record<string, readonly [number, number, number, number]>

// the lock screen (lock.screen): its clock travels to and from the bar. Picked by the user on a prototype
export const LOCK = {
  unlock: 640, // ms, to the bar
  lock: 480, // ms, from the bar
  swap: 0.72, // how far along the way the serif starts to turn into the bar's SF Pro
  // the flight's easing, only here. Its middle has to stay slow: past some 50px a frame the eye sees separate
  // clocks instead of one that moves (the first try, 0.5 0 0.1 1 over 560ms, made 83)
  travel: [0.3, 0, 0.2, 1] as const,
  // the start of the session: the mark on black, then its block opens into the wallpaper
  hold: 900, // ms, the mark stays
  open: 900, // ms, the block grows to the whole screen
  opening: [0.7, 0, 0.2, 1] as const,
}

// the end of the session (closing): the wallpaper closes into the mark on LOCK.opening's curve. Picked on a prototype
export const CLOSING = {
  close: 640, // ms, the whole screen to the mark's block
  rest: 200, // ms, the mark before the session ends
  ask: 1500, // ms apps get to close before the card names them
}
