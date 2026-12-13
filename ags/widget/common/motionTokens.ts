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
