# HANDOFF: Bloom finished; dock work deferred

`P` = `~/.config/ags/docs/superpowers/plans/2026-12-13-bloom` (gitignored). `P/README.md`, `P/review.md`.

## State
All 7 review findings fixed, lab-checked in part, committed and on `main` (`be2f336`, same as `bloom`).
User restarted and approved it. T9 ticked, `dock` brought up to `main`. 398 tests pass.

## Remaining
Deferred by the user: dock T13 (Minimize and Hide), to be done along with the other dock features.

## Open
- Fused pills over a half-light, half-dark wallpaper can still be hard to read (lab: about 1.5:1 on the
  clock). Pre-existing: `lightGlass` mixes its tint in linear light, the screen looks like an sRGB mix.
  Other option: each pill picks its own ink while fused. Ask the user first.
- Idle pomodoro "25:00" nearly invisible on light glass (seen in lab, not from the fixes).
- Never seen on screen: low-battery / recording red, battery >= 92% limit text, media and privacy
  popovers, tray submenus, second-monitor thumbnail.
- Battery and system popovers drop 1-3 frames in the bounce; a critical toast once looked tall.

## Note
The user wants the main session's context kept under 220K: delegate lab runs and reviews to subagents.
