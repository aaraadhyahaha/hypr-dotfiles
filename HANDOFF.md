# HANDOFF: launcher review finished and pushed; next surface is the user's pick

There is no phase plan (`composed-pondering-aurora.md` doesn't exist for this work). The "plan" is the
`ui-review` skill (`ags/.claude/skills/ui-review/SKILL.md`, local only). Repo root is `~/.config`; the shell is `ags/`.

## Goal
Premium UI/UX through a closed loop. The surface is shot in the nested lab and judged by a fresh `ui-critic`
against `ags/PRINCIPLES.md`. One fix at a time, with before/after proof. The user rules on taste and conflicts.

## Done (committed and pushed to origin/main)
- `890b205`: launcher brief + 3 reference images (`ags/docs/ui-review/launcher/`). The recipe
  `scripts/ui-shots/recipes/launcher.sh` shoots 15 states + open/close strips. Fix: `run.sh -r REV` crashed on `:!@girs`.
- `da25e59` launcher fixes. Critic verdict was **pass** after 3 rounds:
  - `$sheet-fill` (87%; was 92% in `da25e59`, tuned by the user in `c70e5cf`) for launcher/files/clipboard. New precedent "Search sheets are near-solid" (P1 over P8, user ruling).
  - `placeExtras` (model.ts): launcher rows lead only at 4+ chars. "fi" → Firefox.
  - Message rows (`.lnch-row.info`) are centred and never selected.
  - Files pane text ≥4.5:1 in both modes.
  - Action footer: `footerActions`/`showFooter`, `.lnch-foot`/`.lnch-key`. It replaces the per-row hints and is in the kit in DESIGN.md.
  - Calc mode keeps the last answer while typing (no empty card per keystroke).
- Tests: 402 pass (`npm test`). `scripts/ui-lint.sh` ok.

## Open bugs
- **Calc error shows "0"** (P6). `12*)(` gives a selected "0" row that Enter copies. The user didn't pick it this round: ask before fixing.
- Critic minors, not acted on:
  - The overlay scrollbar crosses the selected row's fill.
  - With an empty field, the caret touches the "S" of the placeholder.
  - Emoji are small in emoji-mode rows.
  - Shell mode shows "Run in terminal" twice, as row 2 and in the footer. Row 2 is kept for pointer users (P7).
  - The footer's ⇧/↵ keys are faint at scale 1.
  - Emoji search "smile" returns only the cat.

## Remaining
1. The user checks on the real screen (unverified):
   - how the near-solid panel feels;
   - whether the footer keys are legible at scale 1;
   - whether the selection droplet re-animates per keystroke in calc mode;
   - open/close smoothness and crispness.
2. The recipe's calc shots now pause 800ms (was 400, which raced the selection). Not re-run since.
3. The user picks the next surface to review with the `ui-review` skill. They attach refs after /clear.
4. Pre-existing lint (`scripts/ui-lint.sh --all`):
   - `pulse 1.4s` is hardcoded in `_base.scss`/`_bar.scss`;
   - 10 odd-px spacings.

   Ask before touching them.

## Parked (from Bloom, unchanged)
- Dock T13 (Minimize and Hide) is deferred, to be done with the other dock features.
- Fused glass pills over a half-light wallpaper read at ~1.5:1 on the clock. Ask first.
- Idle pomodoro "25:00" is nearly invisible on light glass.
- Popover bounce drops 1–3 frames.
- Never seen on screen: low-battery/recording red, battery ≥92% text, media/privacy popovers, tray submenus,
  second-monitor thumbnail.

## How to verify
- `cd ~/.config/ags && npm test` · `scripts/ui-lint.sh` (`--all` for the whole tree)
- Shots: `scripts/ui-shots/run.sh launcher [-s "1 1.5"] -w "indigo_garden.png pastel_layers.png" -m "dark light" [-r REV] -l LABEL`
  → `~/.cache/ui-shots/launcher/LABEL/` (a full matrix takes ~6 min). The before/after of this review are in `before/` and `after/` there.

## Cleanup / state
None. The lab is stopped, there are no uncommitted changes, and main = origin/main.

## Gotchas
- Regular glass takes its body opacity from the `.glass-fill` probe's CSS `color` (glass.ts › readColors),
  not from the panel's background. Override it per window (see `_launcher.scss`, `_overview.scss`).
- Under live glass, text colour is the surface ink; muted/faint are **opacity** steps (0.7 / 0.5), and nested
  classes stack. The `.empty` step hit the preview placeholder twice.
- Hover selects a row in the launcher, so a "hover" shot is a selection shot. The lab's pointer warp sometimes
  sends no motion: the 1-indigo_garden-dark hover cell keeps Chrome selected.
- Async rows (calc) need ≥400ms after the last key before a shot, or the droplet is caught mid-ramp.
- `run.sh` reads the recipe from the working tree even with `-r REV`: only the shell code comes from REV.
- Only one lab at a time (`scripts/dock-lab/stop.sh` if `/run/user/1000/dl` exists).
- Never click Control Center toggles, the power menu or caffeine in the lab.
- Keep the main session under ~220K context: delegate lab runs where possible.
