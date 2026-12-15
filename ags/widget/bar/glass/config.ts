import { MOTION } from "../../common/motion"

// Every Liquid Glass tunable, in one place (bar.glass in FEATURE_MAP.md).
// Lengths are LOGICAL px; the shader converts with the surface scale (1.5 on eDP-1).
// Names under `shader` are Glass.Area params (glass-area.c PARAM_NAMES) and are sent as-is.
export const GLASS = {
  // On (default): the Liquid Glass pills; needs the installed helper (native/glass/HANDOFF.md › How to verify).
  // Off: the classic bar (48px, one blurred body, no gi://Glass, no wallprep).
  enabled: true,

  // the look: one of PRESETS (below). `ags request glass preset <name>` switches live.
  preset: "bold-rim" as const, // a PresetName

  // "regular": the preset's tint. "clear": minimal tint, more dimming behind light content.
  variant: "regular" as "regular" | "clear",

  // Glass.Area.texture is only readable with this on (tests/live/smoke_both.js)
  debug: false,

  // defaults under every preset
  shader: {
    bezel: 14, // width of the curved rim
    thickness: 9, // 0 = flat glass, no refraction
    ior: 1.5,
    profile: 3, // bezel height 1-(1-t)^n: finite slope at the edge, so the bend never folds; 0 = squircle
    specular: 0.5, // rim highlight intensity
    "light-angle": 120, // degrees, 90 = light from straight above, 180 = from the left
    "rim-width": 1.6, // how thin the highlight is
    secondary: 0.35, // faint highlight on the edge facing away from the light
    merge: 14, // smooth-min k: how far apart two pills start reaching for each other
    shadow: 0.03, // near-invisible: neither Apple reference shows one
    "shadow-radius": 3,
    "shadow-y": 1,
    "edge-shade": 0.1, // inner darkening across the bezel
    chroma: 0.03, // chromatic aberration, R/B displacement spread; >0.06 starts to read as a rainbow
    squircle: 2, // corner exponent: 2 = circular (true capsules), 4 = squircle
    squish: 0.05, // press stretch: width +5%, height -5% at full press
    frost: 0, // light backdrop blur radius (0 = sharp lens)
    glow: 0.18, // press light at the press point
    "glow-radius": 28, // how far the press light spreads at full press
    saturation: 1.3, // the refracted backdrop's saturation: the glass takes on the wallpaper's colour
    "round-bezel": 0.9, // round shapes are almost all bezel (this x their radius): they read as lenses
    "hl-bezel": 5, // highlight bezel for long highlights (round ones use round-bezel)
    "hl-thickness": 6, // highlight lens: a lens inside the lens
    "hl-rim": 0.55, // highlight rim light
    "hl-lift": 0.04, // highlight body brightening
    energy: 0.3, // open state: accent light at full energy (along the bezel; a third of it across the centre)
    "energy-rim": 0.6, // open state: rim this much brighter
  },

  // Highlights: active / hover / open states as glass nested in the pill (glass.ts › highlights).
  // Alphas are how much of the colour tints the glass: accent for active/on, the pill's ink
  // colour for hover/open/anchor. Accent alphas grow if the content on them needs more contrast.
  highlight: {
    inset: 4, // capsule this far inside the pill, concentric with it
    pipGrow: 2, // the active workspace droplet: the pip grown by this much
    active: 0.85, // the active workspace
    on: 0.86, // toggles that are on (caffeine)
    hover: 0.1,
    open: 0.14, // a menu button whose popover is open
    anchor: 0.06, // the Control Center pill's resting well
    press: 0.06, // added while pressed
  },

  // Light glass, adaptive content (lightGlass in glassModel.ts): the glass is a light lift of
  // `base`; the content is white until the glass is as bright as `flip`, then dark. Dark ink short
  // of `contrast` (or `worst` over a busy backdrop) gets up to `max` tint; light ink short of
  // `worst` on the mean (or `lightWorst` on the brightest tenth) gets up to `maxDim` dimming.
  // Backdrop luminance is measured once per wallpaper/layout, never per frame.
  tint: {
    contrast: 4.5,
    worst: 3, // against the backdrop's worst tenth: bold bar text over busy wallpapers
    flip: 0.36, // glass luminance (a mid-light grey): white content below, dark from here up
    lightWorst: 2, // white over the brightest tenth: below this the whole pill dims
    regular: { base: 0.08, max: 0.3, maxDim: 0.35 },
    clear: { base: 0.03, max: 0.15, maxDim: 0.5 },
  },
  // Glass surfaces beyond the bar (GlassSurface, widget/common/GlassSurface.tsx; rollout in
  // native/glass/HANDOFF.md › Glass rollout). Regular glass can sit over any window, so it is
  // never heavier than the old glass-off fill it replaces: its body matches `$glass-panel`'s
  // darkness over every backdrop (regularGlass; the colour is read from `.glass-fill`).
  surface: {
    hint: 0.05, // ink hint when no wallpaper is measured yet (dark: light ink)
    selected: 0.12, // highlight alpha of a list's selected row (ink-coloured)
    platter: 0.075, // a platter's ink tint (the old $glass-card on dark)
    platterAccent: 0.95, // an accent platter (today): reads as the old solid accent disc
    specular: 0, // no rim light round panels: it read as a border (the bar's pills keep theirs)
    radius: 16, // $radius-lg: panels and cards
  },
  // busy backdrops (stripes, surf, text: mean neighbour difference from `from` to `to`) get up to
  // `frost` px of blur under each pill so its content stays readable; smooth ones stay sharp
  busy: { from: 0.015, to: 0.06, frost: 3.5 },
  // luminance of the two content colours ($glass-ink-light / $glass-ink-dark in _tokens.scss;
  // the dark ink is 85% black, so a little backdrop shows through)
  ink: { light: 1, dark: 0.01 },

  // pill geometry (keep in sync with .glass-pill in styles/_bar.scss)
  radius: 999, // clamped to half the pill height: a capsule

  motion: {
    lensIn: MOTION.enter, // lens strength 0 → 1 when a pill appears (no opacity fade)
    pressResponse: MOTION.base, // spring period of the press squish
    morphResponse: MOTION.enter, // spring period of a pill changing size or splitting off
    damping: 1, // critically damped: no bounce (DESIGN.md › Motion)
    // a highlight moving to a new item: its leading edge springs faster than its trailing edge,
    // so it stretches like a droplet on the way (both critically damped)
    dropLead: MOTION.base,
    dropTrail: MOTION.slide,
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

type Shader = Partial<Record<keyof typeof GLASS.shader, number>>
export type Preset = { shader: Shader; tint?: { base: number; max: number; maxDim: number } }

// Named looks. Each overrides GLASS.shader (and the regular tint) for this preset.
export const PRESETS = {
  // barely there: thin rim light, a narrow lens, almost no tint
  clear: {
    shader: {
      bezel: 9, thickness: 7, specular: 0.55, "rim-width": 1.0, secondary: 0.3,
      shadow: 0.03, "shadow-radius": 4, "shadow-y": 1.5, "edge-shade": 0.03, chroma: 0.01,
    },
    tint: { base: 0.04, max: 0.2, maxDim: 0.3 },
  },
  // the default: a calm centre, a liquid bezel, a crisp lit rim
  balanced: {
    shader: {
      bezel: 11, thickness: 10, specular: 0.7, "rim-width": 1.1, secondary: 0.35,
      shadow: 0.03, "shadow-radius": 4, "shadow-y": 1.5, "edge-shade": 0.05, chroma: 0.015,
    },
    tint: { base: 0.08, max: 0.3, maxDim: 0.35 },
  },
  // a whiter, slightly frosted body (1px blur) for busy wallpapers
  "frosted-light": {
    shader: {
      bezel: 11, thickness: 9, specular: 0.6, "rim-width": 1.2, secondary: 0.35, frost: 1.2,
      shadow: 0.03, "shadow-radius": 4, "shadow-y": 1.5, "edge-shade": 0.04, chroma: 0.01,
    },
    tint: { base: 0.16, max: 0.38, maxDim: 0.3 },
  },
  // the most visible: a wider, stronger lens and a brighter rim
  "bold-rim": {
    shader: {
      bezel: 15, thickness: 14, specular: 1.0, "rim-width": 1.4, secondary: 0.45,
      shadow: 0.03, "shadow-radius": 5, "shadow-y": 2, "edge-shade": 0.1, chroma: 0.004,
    },
    tint: { base: 0.1, max: 0.32, maxDim: 0.35 },
  },
} satisfies Record<string, Preset>
export type PresetName = keyof typeof PRESETS

// Which pill a newly shown pill splits off from (and merges back into when it hides).
export const SPLITS_FROM: Record<string, string> = { media: "clock" }
