# HANDOFF: Bloom menus, dock menu fix, uniform bar glass

**Status: kit, power menu and bar glass done and approved; UI briefs not started.**
Plan: `ags/docs/superpowers/plans/2026-12-13-bloom/README.md` (gitignored, this machine only; its
table is ticked up to date). Beside it: `kit.md`, `tasks/`, `design.md` (main session only).
Agent types `bloom-ui` / `bloom-ui-high` are in `ags/.claude/agents/` (local only).

Work lives on branch `bloom`, worktree `~/Projects/config-bloom` (not merged to `main`; live shell
untouched).

## Done (on `bloom`)
- T0 worktree (symlinks `node_modules`, `@girs`, `colors.scss`; excluded via `.git/info/exclude`).
- T1 `cf069ec`: Bloom kit (`widget/common/bloom.ts`, `bloomModel.ts` + test, `styles/_bloom.scss`,
  `$bloom-*` tokens), `CURVES.pop`, `ENTER.bloom`/`bloomLarge`, Motion origins top-right/left/right,
  popover SCSS split into per-brief partials, power menu as Bloom tiles. DESIGN.md + FEATURE_MAP
  (`core.bloom`) updated.
- D2 `377d62b` (Sonnet subagent): `BarLayout` + `barSlots` keep the clock exactly centred at an even x;
  `joinShapes` makes fused pills one shader shape (no neck). Verified in the lab at 1.5.
- G1 and G3: user tried both in the visible lab at 1.5: "both fine, absolutely nice". Merge style
  stays the default (one seamless capsule).
- Tests: 396 pass. `ags bundle` compiles.

## Remaining
1. U wave (parallel, up to 4): U1 U2 U3 U4 U5 U6 U8 with `bloom-ui`, D1 with `bloom-ui-high`.
   Spawn prompt exactly as README › Spawning (brief + `kit.md` only). Review each per README ›
   Reviewing each task, commit with its FEATURE_MAP entry, tick the table.
2. M1 (main, during the U wave): mock Control Center + calendar on the canvas, then G2 (user approves),
   then C1–C3.
3. T9: cleanup, `/code-review`, fast-forward `main`, user restarts the shell; then rebase branch `dock`
   (`~/Projects/config-dock`, next T13).

## Gotchas learned this session
- The bar's glass ink rule (`_bar.scss` `glass-ink`: `.glass-pill.ink-* button { color }`) outranks
  anything on buttons inside bar popovers. Kit colours go on `label`/`.icon`; `kit.md` › Rules says so.
- GTK accepts CSS `var(--tone)` and it inherits; `rgb(%…)` from `color.mix` is fine.
- `ags bundle` output is a base64 shell script; decode it to grep the CSS.
- Visible lab at 1.5: Hyprland rejects 1.5 unless the output size divides by 3. Float the lab window
  on the host and resize it to 1896x1005 (`hl.dsp.window.float` / `resize` on its address), then
  `hyprctl eval 'hl.monitor({ output = "WAYLAND-1", mode = "preferred", position = "auto", scale = 1.5 })'`
  inside the lab, then restart the lab shell. Result: 1264x670 logical.
- Unverified: the bloom overshoot never clipping at the panel edge; media pill split with D2.

## Cleanup / state
Lab stopped. No temporary system state. Worktree clean. Live shell untouched.
