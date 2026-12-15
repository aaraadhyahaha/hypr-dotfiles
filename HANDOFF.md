# HANDOFF: Control Center revamp, layout built, Liquid Glass not yet

Branch `cc-revamp` (not pushed; `main` = origin/main = `dcd5698`). Repo root is `~/.config`; the shell is `ags/`.
No phase plan file; the process is the `ui-review` skill (`ags/.claude/skills/ui-review/SKILL.md`). Surface id `cc`.

## Goal
"Completely revamp the entire control center to be modern", after macOS Tahoe: `ags/docs/ui-review/cc/refs/`,
brief in `ags/docs/ui-review/cc/brief.md`.

**User's standing instruction:** use subagents wherever there is a gain.

## Decided by the user (2026-12-15)
- Glass modules with no backing panel, **using the project's real Liquid Glass (`Glass.Area`, as on the bar)**,
  not the CSS + Hyprland blur mock-up. On = white circle. (Recorded in `PRINCIPLES.md › Precedents`.)
- Drop header, CPU/RAM/Temp graphs and battery/profile line.
- Bind **Super+A** to `ags request toggle-cc` (`hypr/conf/shell.lua`; not done yet).

## Done
- 4-column grid (`Modules.tsx`, `Sliders.tsx`, `MediaMini.tsx`, `QuickSettings.tsx`; `CELL` 72, `GAP` 10 in `cc.ts`).
  Looks right at 1.5 scale, dark and light. No clicks on the new controls have been tested.
- "Before" matrix of the old panel: `~/.cache/ui-shots/cc/before/` (8 cases; all behaviour checks passed).
- Direction sheets the user chose from: `~/.cache/ui-shots/cc/directions/`.
- The `ui-critic` was deliberately not run on the old panel (it is all replaced). Run it on the new one.

## Glass design (worked out, no code written)
Read first: `widget/common/GlassSurface.tsx`, `widget/bar/glass/glass.ts` (`BarGlass`), `config.ts`, FEATURE_MAP `core.glass-surface`.
- **Limits:** 8 shapes per `Glass.Area` (`MAX_SHAPES`), 24 highlights. The `cc` page has 16 modules, so use **two areas**
  (top grid + sliders = exactly 8; the two round rows = 8). No native change or rebuild.
- **Engine changes:** `GlassSurface` gets `shapes` (CSS class → radius; track each match, stop descending), `rim`
  (keep preset `specular`; surfaces force 0) and param overrides. `BarGlass` gets per-pill radius (`track(name, w, radius)`,
  used in `push` and `nestedRadius`). Shader `merge` must be 0 here (14 > `GAP`, neighbours would fuse).
- **Popover origin:** `layerOrigin` doesn't know popovers, so full mode would sample the wrong wallpaper. Use
  bar window origin + `Gdk.Popup.get_position_x/y()` + `get_surface_transform()` + `area.compute_point(popover)`;
  re-push on the popup surface's `layout` signal. `judgeRegular` needs the same origin.
- **Shapes must be stable widgets:** MediaMini needs a persistent `.cc-mod` box around its `<With>`.
- **Entrance:** no `bloomEnter` slide when glass is available (the lens ramp is the entrance); keep it as the fallback.
  Still add class `bloom-pop` and `set_has_arrow(false)`.
- **Mode, chosen on the popover's `show`:** `full` over bare desktop, `regular` when a tiled, fullscreen or
  overlapping floating window (or a visible special workspace) is under it. Full mode paints wallpaper, so over a
  window it lies. Logic like `widget/desktop/state.ts` `uncovered`.
- **Hyprland:** regular mode needs the bar's popups to blur windows: `bar-blur-popups` in `hypr/conf/shell.lua` sets
  `xray = true` for `bar|desktop`. Drop it for `bar`, keep it for `desktop`.
- **On state:** shader highlight, not CSS fill. Put `.on` on the capsule's well button too; set the CC's
  `.glass-accent` probe colour to `$glass-tint` (white); force the glyph blue over the `hl-ink-*` rules.
- **Ink:** content flips `ink-light`/`ink-dark` per shape by backdrop, not by theme. Add a `.glass-shape` ink rule;
  CC CSS fills go transparent under `.glass-surface.live`. Selectors must outrank `.bloom.large.cc button…` (0,3,1) / `.cc-mod` (0,4,0).
- **Panels (Wi-Fi, BT, Audio):** each one `GlassSurface` (radius 32, rim). In `_panels.scss`, rows keep ink colour on
  hover/`.selected` (the highlight draws the state), no head wash, `Switch.tsx` gets class `glass-solid`.

## Ask the user (with shots)
- **Their "Destination" goal widget is top-right, under the panel** (`~/.local/state/ags/desktop.json`, size l, col 13 of 17).
  Full mode paints wallpaper over it inside each module; counting widgets as "something under" means they would
  almost never see refraction. Shoot both with that layout copied into the lab and let them choose.

## Remaining
1. Engine changes, then CC and panel wiring + styles (the two touch different files; can run as parallel subagents
   once the `GlassSurface` props above are fixed).
2. Remove the `CC_STYLE` trial (`QuickSettings.tsx`, `_quicksettings.scss` blocks `style-glass|solid|tone`); the solid
   `$primary` look stays only as the no-glass fallback. Delete the six unused files and their styles/FEATURE_MAP
   entries (`Sliders.tsx` still exports `readBrightness`/`setBrightness` to the launcher).
3. Super+A bind. Restyle check: no visible focus ring was seen after Tab (P7) in the old panel; verify the new one.
4. `recipes/cc.sh` click coordinates (`CC_*`) and `contrast` rects are for the **old** layout: update them.
5. After matrix, `ui-critic`, fix material findings, DESIGN.md (On-state rule, Bloom popovers, Motion table) and
   FEATURE_MAP `cc.*` in the same commits.
6. User checks on the real screen: glass crispness on eDP-1, open/close smoothness, P6 latency.

## How to verify
- `cd ~/.config/ags && npm test` (404 pass) · `scripts/ui-lint.sh` (ok; one odd-px warn, the slider knob's `-7px`)
- `PIPEWIRE_REMOTE=$XDG_RUNTIME_DIR/pipewire-0 scripts/ui-shots/run.sh cc-look -s 1.5 -w sequoia.jpg -l LABEL` (~1 min)
- Full: same with `run.sh cc -w "sequoia.jpg pastel_layers.png" -m "dark light"` (~6 min, run in background)
- Old look: add `-r dcd5698` (not `-r HEAD`, which now has the new layout)

## Gotchas
- **One lab at a time:** subagents must not run `ui-shots` concurrently.
- Without `PIPEWIRE_REMOTE` the lab has no audio (volume 0, mic "muted").
- Never click toggles, sliders, lock or power in the lab: they act on the real system.
- The working tree is what the live shell loads. An AGS restart on this branch shows the unfinished glass mock-up;
  `git switch main` brings the old panel back.
- The lab loads `hypr/conf/shell.lua` from this checkout, so layer-rule changes are testable there.
- `run.sh` links `native/` to the working tree. If `glass-area.c` is ever changed, don't `meson install` over
  `~/.local` while the live shell has the library loaded.
- `tsc --noEmit` already errors on `QuickSettings.tsx` (popover `self` type) and `Stats.tsx`; not from this work.

## Carried over (launcher review, done and pushed)
- Open: calc error `12*)(` shows a selected "0" that Enter copies (P6); ask before fixing. Minor critic items and the
  parked Bloom list are in `git show dcd5698:HANDOFF.md`.

## Cleanup / state
Lab stopped, no temporary system state.
