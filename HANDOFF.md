# HANDOFF: Bloom menus, dock menu fix, uniform bar glass

`P` = `~/.config/ags/docs/superpowers/plans/2026-12-13-bloom` (gitignored, this machine only).
Read `P/README.md`; `P/kit.md` and `P/design.md` are beside it.

## Phase & goal
Bloom restyle of every popover and menu, plus the dock-menu and bar-glass fixes. All build tasks are
done on branch `bloom` (worktree `~/Projects/config-bloom`). Only **T9** (cleanup, checks, review, go
live) is left. It has not been started: the user asked the last session to stop before it.

## Done
- T0, T1, G1, D1, D2, G3, the U wave, M1, G2.
- C1–C3: Control Center `a9c2312`, its Wi-Fi/Bluetooth/Audio panels `2348004`, date menu `83b4f5f`.
  Compared with the boards at 1.5, all corners checked. The user was shown the captures and asked for
  no changes; they declined a fake-player capture of the media card.

## Open bugs
None known. Seen once, unchecked: a critical toast looked tall with empty space below its text (lab).
No toast code changed on `bloom`; not compared with `main`.

## Remaining (T9, README › T9)
1. Remove dead rules: `popover.qs-pop`, `popover.dw-menu-pop`, `box.menu`, `button.menu-item` (all in
   `_popovers.scss`), `.dock-menu-sep/-check`, unused glass rules.
2. DESIGN.md; FEATURE_MAP (check `core.bloom` / `core.glass-surface` "used by").
3. Light theme; open-frame timing no worse than before.
4. Make `scripts/dock-lab` isolate dconf itself (see Gotchas).
5. `/code-review`; show the user the findings before fixing.
6. Rebase `bloom` on `main` (main has handoff commits bloom lacks, so a fast-forward fails as is),
   then fast-forward `main`. The user restarts the shell.
7. After that, with the user: check the tray menu on the live shell.
8. Then rebase branch `dock` (`~/Projects/config-dock`); next dock task is T13.

## How to verify
```sh
cd ~/Projects/config-bloom/ags
npm test                              # 398 pass
ags bundle app.ts /tmp/bloom-check    # compiles TS + SCSS
```
Lab commands: `P/README.md › Lab`. Corner crops:
`sh P/reference/corners.sh shot.png out.png x1 y1 x2 y2` (panel rect in physical px).
Last captures: `P/reference/after-cc/` (1–3 are board left, lab right). They show real network and
device names: never publish them.

## Cleanup / state
Nothing to undo: lab stopped, `~/.config/dconf/dllab` deleted, `bloom` worktree clean, live shell and
`main` code untouched. Nothing pushed.

## Never seen rendered
Media popover and the Control Center media card (needs a player), audio rows and app sliders (lab has
no pipewire), Wi-Fi password entry, privacy popover, tray menu, light theme, bloom overshoot clipping.

## Gotchas
- **The lab shares the real dconf** (notification history, DND). Isolate it before notifying, clearing
  or toggling DND in it (README › Lab).
- Briefs can be wrong: capture every surface before committing.
- GTK line boxes are taller than the boards': check card and tile heights.
- A radius on a `scrolledwindow` clips nothing without `overflow={Gtk.Overflow.HIDDEN}`.
- The bar's glass ink rule outranks anything on buttons inside bar popovers: colour `label`/`.icon`.
- Widget editors: add a `countdown` or `goal` item to the lab's `state/ags/desktop.json`, restart the
  lab shell, right-click it › Edit Widget….
- The lab dock dodges windows: reveal with a move to y=719, then re-read icon positions.
- `ags bundle` output is a base64 shell script; decode it to grep the CSS.
