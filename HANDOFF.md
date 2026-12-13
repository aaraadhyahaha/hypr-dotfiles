# HANDOFF: UI review system built; launcher review next

There is no phase plan for this work (no `composed-pondering-aurora.md`). Its "plan" is the
`ui-review` skill (`ags/.claude/skills/ui-review/SKILL.md`). Repo root is `~/.config`; the shell is `ags/`.

## Goal
Premium UI/UX through a closed loop. The surface is rendered in the nested lab and judged on pixels by a
fresh critic (`ui-critic` agent) against written principles. One fix at a time, with before/after proof.
The user rules on taste and on principle conflicts.

## Done (committed on main)
- `b0824cb` `ags/PRINCIPLES.md`: P1–P11, a conflict order, precedents. The user approved the order, the
  limits (≤3 type sizes, 2 weights, 1 accent per surface) and the 5 precedents. Rule they added: on any
  conflict a precedent doesn't cover, always ask the user, naming the order's suggested winner.
  `ags/CLAUDE.md` points at it.
- `121cfaf` tooling:
  - `ags/scripts/ui-shots/run.sh`, `lib.sh`, `recipes/launcher.sh`: lab shots per scale × wallpaper × mode,
    compare sheets, 60fps motion strips.
  - `ags/scripts/ui-lint.sh`.
  - The lab hides the start-hyprland warning.
  - FEATURE_MAP `ui.review`.
- Local only (`.claude/` is gitignored): the `ags/.claude/agents/ui-critic.md` agent (Opus, Read/Glob, no code)
  and the `ags/.claude/skills/ui-review/SKILL.md` skill.
- Tested on the launcher. A full matrix (scale 1, indigo_garden + pastel_layers, dark + light) is in
  `~/.cache/ui-shots/launcher/matrix/`. Open and close strips work.

## Remaining
1. **Launcher review** (`launcher`) with the `ui-review` skill. The user attaches 1–3 reference images
   after /clear. Save them to `ags/docs/ui-review/launcher/refs/`, write `brief.md` there (skill step 0),
   then take before shots at both scales:
   `scripts/ui-shots/run.sh launcher -r HEAD -l before -w "indigo_garden.png pastel_layers.png" -m "dark light"`
   That's about 2.5 min. Then spawn `ui-critic` and follow the skill.
2. A candidate finding the critic should confirm or reject on its own: in light mode the selected row barely
   stands out (`matrix/compare/results.png`).
3. Pre-existing lint issues (`scripts/ui-lint.sh --all`): `pulse 1.4s` hardcoded in `_base.scss`/`_bar.scss`,
   10 odd-px spacings. Ask the user before touching them.

## Parked (from Bloom, still open)
- Dock T13 (Minimize and Hide) is deferred by the user, to be done with the other dock features.
- Fused glass pills over a half-light, half-dark wallpaper read at about 1.5:1 on the clock (`lightGlass` mixes
  in linear light). Ask the user before changing it.
- Idle pomodoro "25:00" is nearly invisible on light glass.
- Never seen on screen: low-battery/recording red, battery ≥92% limit text, media/privacy popovers,
  tray submenus, second-monitor thumbnail.
- Battery/system popovers drop 1–3 frames in the bounce.

## How to verify
- Tests: `cd ~/.config/ags && npm test` (398 passed at the last run. This session changed no TS, so it didn't rerun them).
- Lint: `scripts/ui-lint.sh` (added lines vs HEAD), `--all` for the whole tree.
- Shots: `scripts/ui-shots/run.sh <recipe> [-s "1 1.5"] [-w walls] [-m "dark light"] [-r REV] [-l label]`.
  The output path is printed at the end: `~/.cache/ui-shots/<recipe>/<label>/`.

## Cleanup / state
None. The lab is stopped, and there are no uncommitted changes.

## Gotchas
- `run.sh` uses `scripts/dock-lab`, and only one lab can run at a time. It refuses if `/run/user/1000/dl` exists, so run `scripts/dock-lab/stop.sh` first.
- Recordings must be of a small `region`: full-screen 1080p capture drops frames. Open the surface once,
  run `region_of <namespace> 16`, close it, then `rec` (see `recipes/launcher.sh`). The first open takes about 0.7s.
- Strips show order and shape, not smoothness. Motion feel and crispness on eDP-1 are the user's call.
- `hyprctl layers` geometry is logical px, and `grim -g` takes logical px. Don't pass `-o` together with `-g`.
- Popovers (date menu, Control Center) aren't layers, so `region_of` can't find them. Use `region X Y W H`.
- Never click the Control Center toggles, the power menu or caffeine in the lab: system services are shared.
- No `rsync`/`bc` on this machine. `run.sh` copies with tar and links `native/` (280 MB), `docs`, `node_modules`, `@girs`.
- The user wants the main session's context kept under 220K: delegate lab runs to subagents where possible.
