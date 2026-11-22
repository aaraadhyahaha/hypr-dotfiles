import { MOTION } from "../../common/motion"

// Every Liquid Glass tunable, in one place (bar.glass in FEATURE_MAP.md).
// Lengths are LOGICAL px; the shader converts with the surface scale (1.2 on eDP-1).
// Names under `shader` are Glass.Area params (glass-area.c PARAM_NAMES) and are sent as-is.
export const GLASS = {
  // Off: the classic bar (48px, one blurred body, no gi://Glass, no wallprep).
  // On: the Liquid Glass pills. See native/glass/HANDOFF.md › Re-enabling.
  enabled: false,

  // "regular": more tint, for legibility. "clear": minimal tint plus a dimming layer
  // that only grows over bright backdrops.
  variant: "regular" as "regular" | "clear",

  // Glass.Area.texture is only readable with this on (tests/live/smoke_both.js)
  debug: false,

  shader: {
    bezel: 14, // width of the curved rim
    thickness: 9, // 0 = flat glass, no refraction
    ior: 1.5,
    specular: 0.5, // rim highlight intensity
    "light-angle": 120, // degrees, 90 = light from straight above, 180 = from the left
    "rim-width": 1.6, // how thin the highlight is
    secondary: 0.35, // faint highlight on the edge facing away from the light
    merge: 14, // smooth-min k: how far apart two pills start reaching for each other
    shadow: 0.22,
    "shadow-radius": 3,
    "shadow-y": 1,
    "edge-shade": 0.1, // inner darkening across the bezel
    chroma: 0.03, // chromatic aberration, R/B displacement spread; >0.06 starts to read as a rainbow
    squircle: 4, // corner exponent: 2 = circular, 4 = squircle
    squish: 0.05, // press stretch: width +5%, height -5% at full press
  },

  // Adaptive tint: the smallest tint (or, for "clear", dimming) that keeps the bar text at
  // `contrast` against the backdrop under each pill, never below `base` or above `max`.
  // Backdrop luminance is measured once per wallpaper/layout, never per frame.
  tint: {
    contrast: 4.5,
    regular: { base: 0.32, max: 0.82 },
    clear: { base: 0.06, max: 0.12, maxDim: 0.55 },
  },

  // pill geometry (keep in sync with .glass-pill in styles/_bar.scss)
  radius: 999, // clamped to half the pill height: a capsule

  motion: {
    lensIn: MOTION.enter, // lens strength 0 → 1 when a pill appears (no opacity fade)
    pressResponse: MOTION.base, // spring period of the press squish
    morphResponse: MOTION.enter, // spring period of a pill changing size or splitting off
    damping: 1, // critically damped: no bounce (DESIGN.md › Motion)
  },

  wallpaper: {
    // awww's --transition-duration in ~/.config/hypr/scripts/wallpaper-set.sh; the glass swaps
    // to the new wallpaper only once the transition has finished drawing it
    transition: 1600,
    // a few frames of slack at awww's --transition-fps 60, plus scheduling noise
    margin: 50,
    debounce: MOTION.fast, // one cache write fires several file events
  },
}

// Which pill a newly shown pill splits off from (and merges back into when it hides).
export const SPLITS_FROM: Record<string, string> = { media: "clock" }
