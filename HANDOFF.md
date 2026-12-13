# HANDOFF: Bloom, go live then fix the review findings

`P` = `~/.config/ags/docs/superpowers/plans/2026-12-13-bloom` (gitignored, this machine only).
Read `P/README.md`. The review findings are in `P/review.md`.

## Phase & goal
T9 of the Bloom plan (popover and menu restyle, dock menu fix, uniform bar glass), on branch `bloom`
(worktree `~/Projects/config-bloom`). The user's order for this session:
**(A) get the new UI live, then stop. (B) then the fixes.**

## Done
- All build tasks, plus T9 steps 1–5 (`f087f53`): dead rules and presets removed, docs, lab isolates dconf,
  light theme checked, open-frame timing measured, `/code-review` run and shown to the user.
- `npm test` 398 pass; `ags bundle` compiles.

## Open bugs
- The 7 findings in `P/review.md` (1 and 2 matter; none fixed).
- Battery and system popovers drop 1–3 frames during the bounce (`P/reference/timing/README.md`). Keep the
  bounce unless the user says otherwise.
- Seen once, unchecked: a critical toast looked tall with empty space below its text (lab).
- Pre-existing, not Bloom: Control Center RAM/Temp show `--` for 2–3 s after opening.

## Remaining
### A. Go live (then stop)
1. `git -C ~/Projects/config-bloom rebase main` (main has handoff commits bloom lacks).
2. Run "How to verify".
3. `git -C ~/.config merge --ff-only bloom`. Hyprland auto-reloads `motion.lua`; the running shell keeps
   the old UI until restarted.
4. Ask the user to restart the shell (`agsr`), then check the tray menu on the live shell with them.
5. **Stop. Wait for the user before B.**

### B. Fixes (the user's process)
The **main session runs on Sonnet 5.5 at xhigh effort** (the user sets it: `/model sonnet`, `/effort xhigh`).
1. The main session itself, no planner agent: review the findings in `P/review.md` against the code, decide
   each solution, write briefs with disjoint files to `P/tasks/F*.md` (like the existing ones). No code
   edits. Then **stop**, tell the user the solutions, and wait.
2. Then fix subagents implement the briefs: `bloom-ui` (medium), `bloom-ui-high` for the hard ones
   (finding 2 at least). Brief rules and prompt: `P/README.md › Spawning`. They work in the `bloom` worktree.
3. Main reviews, reproduces 1 and 2 in the lab, commits, then goes live again as in A.1–A.4.

### C. After
Rebase branch `dock` (`~/Projects/config-dock`); next dock task is T13. Tick T9 in `P/README.md`.

## How to verify
```sh
cd ~/Projects/config-bloom/ags
npm test                              # 398 pass
ags bundle app.ts /tmp/bloom-check    # compiles TS + SCSS
```
Lab commands: `P/README.md › Lab`. Captures: `ags request bar-debug popup <power|datemenu|battery|sysmini|cc-btn> on|off`.

## Cleanup / state
Lab stopped, `~/.config/dconf/dllab` gone, `bloom` worktree clean, nothing pushed. `main` code and the live
shell are untouched.

## Never seen rendered
Media popover and Control Center media card, audio rows and app sliders, Wi-Fi password entry, privacy
popover, tray menu, bloom overshoot clipping.

## Gotchas
- The lab now copies dconf itself (no manual `DCONF_PROFILE` step, despite `P/README.md › Lab`). The copy
  includes notification history, so lab captures can show real notifications: never publish them.
- Light theme without touching the real one: copy `ags/` and `hypr/` to a temp dir, render `colors.scss`
  with a matugen config holding only the `ags` template and custom colours (`-m light`, no post_hook), run
  `shell.sh <copy>`, and `gsettings` `color-scheme prefer-light` inside the lab env.
- Briefs can be wrong: capture every surface before committing.
- The bar's glass ink rule outranks anything on buttons inside bar popovers: colour `label`/`.icon`.
- GTK line boxes are taller than the boards': check card and tile heights.
- A radius on a `scrolledwindow` clips nothing without `overflow={Gtk.Overflow.HIDDEN}`.
- The lab dock dodges windows: reveal with a move to y=719, then re-read icon positions.
- `ags bundle` output is a base64 shell script; decode it to grep the CSS.
