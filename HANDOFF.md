# HANDOFF: Control Center revamp, glass working, four user rulings to build

Branch `cc-revamp` (not pushed; `main` = origin/main = `dcd5698`). Repo root is `~/.config`; the shell is `ags/`.
No phase plan file; the process is the `ui-review` skill (`ags/.claude/skills/ui-review/SKILL.md`). Surface id `cc`.
Brief and references: `ags/docs/ui-review/cc/`.

**User's standing instruction:** use subagents wherever there is a gain: self-contained briefs, Sonnet medium (high for
the glass engine), `runner` for lab matrices and tests, `ui-critic` for review, **never two lab runs at once**.

## Done
- Glass modules with no backing panel (two `GlassSurface`s of 8 shapes), panels as glass, `full`/`regular` mode picked on
  popover `show` (`ccModel.ts`), Super+A, `CC_STYLE` trial and six dead files removed.
- Fixed in the engine: parallel `glass-wallprep` runs colliding, ink measured at a stale popover origin, black flash on
  open at 1.5 scale (verified in the lab).
- `ui-critic` round 1 (Opus): VERDICT fix. Full matrix for it: `~/.cache/ui-shots/cc/after/` (40/40 behaviour checks).
- DESIGN.md, FEATURE_MAP, PRINCIPLES Precedents updated. 414 tests, ui-lint and sass pass.

**Changed after that matrix, not re-shot:** switch on-look (white track, blue knob), audio slider thumb, capsule text
highlight, mic glyph follows state, black-flash fix, `dnd-off`/`dnd-on` and `hover-tile` contrast in the recipe.

## Remaining
1. Build the user's four rulings (2026-12-15, in PRINCIPLES Precedents):
   - **Ink = "floor"**: make `FLOOR` in `QuickSettings.tsx` the only CC `tintSpec`; remove `INK_TRIALS`, `CC_INK` and the
     `DIRECTION TRIAL` marks (and the FEATURE_MAP "Temporary" line). Panels get it too (never shot). If nothing else uses
     `flip > 1`, drop its regular-mode special case in `glass.ts`. Compare: `~/.cache/ui-shots/cc/directions/ink-*.png`.
   - **Tinted over desktop widgets**: a widget under the column counts like a window. `ccModel.ts` + test, `cc.ts`
     `pickGlassMode`; widget rects come from `widget/desktop/`. The user's: `goal-4`, size l, col 13 of 17, row 0.
     Shots: `.../directions/widget-full-vs-tinted.png`.
   - **Dark Mode icon = half-filled circle** (`contrast`), Night Light keeps the crescent: add to `SYMBOLS` in
     `~/Projects/inlay-icons/symbols.py`, rebuild (installs fonts, affects the live system), use in `Modules.tsx`.
   - **Chevron** on the Wi-Fi and Bluetooth capsules (`chevron_right` exists), faint, right end; add to DESIGN.md (P8).
2. Look shot, then full matrix via `runner`, then `ui-critic` round 2 with `model: "sonnet"`: give it the round-1
   findings below. Three rounds max.
3. Show the user the sheets and the CANNOT JUDGE list; commit.

## Round-1 findings, for the verify round
- Material: contrast over sequoia's teal (ruling above); black flash (fixed); switch two on-looks (fixed); two moons
  (ruling above).
- Minor fixed: capsule highlight not concentric, mic slashed while off, audio slider thumb. Ruled: capsule second action.
- Minor open: no shot of an off capsule (recipe now shoots DND); Wi-Fi panel shows no scanning indicator although the
  brief's matrix says "scanning" (probably never had one: check, then fix the matrix or ask); hovered dark glyph on a
  grey fill unmeasured (contrast line added).
- Rejected: "hover on an on toggle does nothing" (glyph scales). "Dark Mode on in light-theme shots" is the lab reading
  the real `~/.cache/theme_mode`.
- Taste, show the user, don't act: no back button in panels; raw "PipeWire ALSA [continuum]" stream name; panels wider
  than the grid (right edge jumps ~12px); light-theme modules over a window are pale slabs; the brightest thing at rest
  is a moon; content shows on bare wallpaper for a few frames before the lens ramps.

## For the user to check on the real screen
Crispness on eDP-1, open/close smoothness, no black flash on the real popup, P6 latency, Super+A, that the bar's glass
is fine without blur xray.

## How to verify
- `cd ~/.config/ags && npm test` · `scripts/ui-lint.sh` · `npx --no-install sass --no-source-map style.scss >/dev/null`
- `PIPEWIRE_REMOTE=$XDG_RUNTIME_DIR/pipewire-0 scripts/ui-shots/run.sh cc-look -s 1.5 -w "sequoia.jpg pastel_layers.png" -l LABEL`
  (~1.5 min; writes `stats.json` with each shape's ink, and `ags.log`)
- Full: `... run.sh cc -s "1 1.5" -w "sequoia.jpg pastel_layers.png" -m "dark light" -l after` (~6 min; `runner` with a
  Bash timeout of 600000)
- Over the user's desktop widgets, full and tinted: `... run.sh cc-widget -s 1.5 -w sequoia.jpg -l LABEL`

## Gotchas
- Never click toggles, sliders, lock or power in the lab: they act on the real system (DND via lab `gsettings` is safe).
- Without `PIPEWIRE_REMOTE` the lab has no audio.
- A Claude Code safety check blocks `rm` on paths built from shell variables: write to new folders instead.
- At 1.5 a new popup starts at surface scale 2, then 1.5 (`BarGlass.unscaled`).
- The native luminance measure samples at the last `set_origin`; push the origin before measuring.
- `contrast` (lib.sh): unreliable when a glyph fills over half its rect (grayscale icon).
- `tsc --noEmit` errors before this work: `glass.ts` `set_highlight_platter` (missing from `lib.ts`'s type).
- If `native/glass/glass-area.c` changes, don't `meson install` over `~/.local` while the live shell runs.

## Cleanup / state
- Lab stopped; no temporary system state.
- **The live shell** was restarted at 10:49 on 2026-12-15 (via `ags-run.sh`, not by Claude), so it runs a mid-session
  tree. Super+Shift+R picks up the latest. `git switch main` + restart brings the old panel back.
- **Hyprland already runs the new `hypr/conf/shell.lua`**: Super+A, and blur xray for the desktop only (not the bar).

## Carried over (launcher review, done and pushed)
- Open: calc error `12*)(` shows a selected "0" that Enter copies (P6); ask before fixing. Minor critic items and the
  parked Bloom list are in `git show dcd5698:HANDOFF.md`.
