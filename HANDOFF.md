# HANDOFF: Control Center revamp, four rulings built, waiting on the user's decisions

Branch `cc-revamp` (not pushed; `main` = origin/main = `dcd5698`). Repo root is `~/.config`; the shell is `ags/`.
No phase plan file; the process is the `ui-review` skill (`ags/.claude/skills/ui-review/SKILL.md`). Surface id `cc`.
Brief and references: `ags/docs/ui-review/cc/`.

**User's standing instruction:** use subagents wherever there is a gain: self-contained briefs, Sonnet medium (high for
the glass engine), `runner` for lab matrices and tests, `ui-critic` for review, **never two lab runs at once**.
**The user said (2026-12-15) the review loop takes too long.** Keep it short: see "Process" below.

## Done
- Liquid Glass modules and panels, `full`/`regular` mode picked on popover `show`, Super+A (earlier commits).
- The four 2026-12-15 rulings (PRINCIPLES Precedents), all built and shot:
  - Ink = floor: `FLOOR` in `QuickSettings.tsx` is the only CC tint; `INK_TRIALS`/`CC_INK`/trial marks and the
    `flip > 1` case in `glass.ts` are gone.
  - Tinted over desktop widgets: `ccModel.ts` `glassModeFor(clients, monitors, widgets, layers)` + test;
    `cc.ts` `pickGlassMode` passes `desktop.store` rects and `j/layers`.
  - Dark Mode icon `contrast` (half-filled circle) in `~/Projects/inlay-icons/symbols.py`, used in `Modules.tsx`.
  - Chevron (`cc-chevron`) on the Wi-Fi and Bluetooth capsules; DESIGN.md updated.
- Round-2 critic (Sonnet) said fix; fixed: media card text (3.43:1), unmeasured panel text (2.3 to 3.6:1), chevron 2.81:1.
  New: `shapeTint` prop on `GlassSurface` (per shape class, `glass.ts` `shapeTints`); `LARGE_FLOOR` (lightWorst 6)
  for the media card and the three panels; sub lines 82% ink (`.cc-sub`, `$pnl-muted`); selected panel row's sub at
  full ink; panels `shadow: 0` (the shadow was cut flat and showed square patches outside the rounded corners);
  capsule text-button left padding 8px (focus ring clear of the "B").
- Recipes: `cc` has contrast lines for the Bluetooth sub, capture glyph and panels, a wider grayscale rect, a parked
  pointer before `over-window`; `cc-widget` now shoots `desktop`, `tinted` (user's layout) and `full` (no widgets).
- Verified: `npm test` 415 pass, `scripts/ui-lint.sh` ok, sass ok. Round-3 matrix `~/.cache/ui-shots/cc/after3/`:
  8 cases, 40/40 behaviour pass, no warnings, all 184 contrast lines pass (lowest: a 3.20:1 chevron, limit 3).
  The round-3 sheets were not opened by eye, and no round-3 critic ran (skipped on purpose, see Process).

## Decided 2026-12-15 (user answers)
1. Panel darkness: keep `lightWorst: 6` (recorded in PRINCIPLES Precedents).
2. Review done; commit both (ags on `cc-revamp`, and `~/Projects/inlay-icons`).
3. `ui-review` skill rewritten with the faster process (done).
4. Minors the user asked to fix, and their state after lab checks `fix1`/`fix2`/`glassgate1`/`glassgate2`:
   - Glyph flash (P4): fixed. `glass.ts` `track()`/`reset()` add `glass-pending` (opacity 0) to every shape until its first
     measure (window shapes) or the `measureLater` batch (popovers). Side effect: the CC opens ~3-4 frames later with
     bare wallpaper first (open.strip.png). Launcher and desktop-widget shots checked, fine; other glass surfaces
     (OSD, toasts, overview, screenshot, files, clipboard, wallpapers) not shot.
   - DND capsule shows an On/Off sub line: done.
   - Wi-Fi row clipped at the scroll edge: `Panel.tsx` `List` trims its height to whole rows and snaps scrolling to a row
     edge after a 90ms settle delay. Not verified by eye (static shots can't show scrolling); the snap is an instant
     jump, and a taller row (password prompt) could still clip.
   - Bluetooth extra gap above the divider: NOT fixed. Two attempts (empty label out of the tree, then moved into the
     `List` box) left `panel-bt.png` pixel-identical. About 10 logical px extra vs the Wi-Fi panel's last row. Needs a
     measurement of the `List` allocated height, not another guess.
   - Still open minors (not asked): panels wider than the grid; no back button in panels; raw "PipeWire ALSA
     [continuum]" stream name; light-theme modules over a window are pale slabs.

## Remaining
1. Optional: fix the Bluetooth gap by measuring; shoot the other glass surfaces against the `glass-pending` gate.
2. Show the user the sheets and CANNOT JUDGE list; add: open latency of the CC after the gate.

## Process (what to do differently)
Check changes in 2 lab cases (sequoia 1.5 dark + one pastel); full matrix once at the end for the user; one critic
pass, no loop; recipes should print FAIL on contrast limits (text under 4.5, glyphs under 3) instead of anyone reading
files by eye; minors and taste go to the user, not into the loop. **Read `contrast.txt` yourself: a `runner`
summary once said "no problems" when four lines were under limit.**

## For the user to check on the real screen (CANNOT JUDGE)
Crispness on eDP-1; open/close smoothness and no black flash on the real popup (pastel has no motion strips); P6
latency; Super+A; the bar's glass without blur xray; whether Wi-Fi rows reorder under the pointer after the silent
rescan and whether the Bluetooth panel grows as devices appear (needs a recording with a panel open); the new
`contrast` glyph (the live shell may need Super+Shift+R to load the font).

## How to verify
- `cd ~/.config/ags && npm test` · `scripts/ui-lint.sh` · `npx --no-install sass --no-source-map style.scss >/dev/null`
- Look/check (2 cases, ~2.5 min): `PIPEWIRE_REMOTE=$XDG_RUNTIME_DIR/pipewire-0 scripts/ui-shots/run.sh cc -s "1 1.5" -w sequoia.jpg -l LABEL`
  or `... run.sh cc-look -s 1.5 -w "sequoia.jpg pastel_layers.png" -l LABEL` (~1.5 min, writes `stats.json`).
- Full: `... run.sh cc -s "1 1.5" -w "sequoia.jpg pastel_layers.png" -m "dark light" -l LABEL` (~7 min; `runner`, Bash timeout 600000).
- Over the user's desktop widgets: `... run.sh cc-widget -s 1.5 -w sequoia.jpg -l LABEL`.
- Use a NEW label each run. Quick table of every contrast line under limit:
  `cd ~/.cache/ui-shots/cc/LABEL && sort -k4 -n */contrast.txt | head`.

## Gotchas
- Never click toggles, sliders, lock or power in the lab: they act on the real system (DND via lab `gsettings` is safe).
- Without `PIPEWIRE_REMOTE` the lab has no audio.
- A Claude Code safety check blocks `rm` on paths built from shell variables: write to new folders instead.
- At 1.5 a new popup starts at surface scale 2, then 1.5 (`BarGlass.unscaled`).
- The native luminance measure samples at the last `set_origin`; push the origin before measuring.
- `contrast` (lib.sh): unreliable when a glyph fills over half its rect (grayscale icon): the recipe now uses a 31px rect.
- Crop every contrast rect and look before trusting a ratio; rects are fixed logical px read off the scale-1 shot.
- `tsc --noEmit` errors before this work: `glass.ts` `set_highlight_platter` (missing from `lib.ts`'s type).
- If `native/glass/glass-area.c` changes, don't `meson install` over `~/.local` while the live shell runs.
- "Dark Mode on in light-theme shots" is the lab reading the real `~/.cache/theme_mode`, not a bug.
- The lab shows the user's real Wi-Fi/Bluetooth names in `~/.cache/ui-shots`: never publish those shots.
- The `contrast` font install copied files in place and ran `fc-cache -f` on `~/.local/share/fonts/inlay`;
  `python3 build.py` in inlay-icons was NOT run (it also rebuilds the icon themes).

## Cleanup / state
- No lab running, no temporary system state. Old shot dirs under `~/.cache/ui-shots/cc*/` can be deleted freely.
- **The live shell** was restarted 10:49 on 2026-12-15 (via `ags-run.sh`, not by Claude), so it runs a mid-session
  tree. Super+Shift+R picks up the latest. `git switch main` + restart brings the old panel back.
- **Hyprland already runs the new `hypr/conf/shell.lua`**: Super+A, and blur xray for the desktop only (not the bar).
- Uncommitted: only `~/Projects/inlay-icons` (symbols.py, fonts/InlaySymbols.otf, fonts/InlaySymbolsFill.otf, fonts/names.txt).

## Carried over (launcher review, done and pushed)
- Open: calc error `12*)(` shows a selected "0" that Enter copies (P6); ask before fixing. Minor critic items and the
  parked Bloom list are in `git show dcd5698:HANDOFF.md`.
