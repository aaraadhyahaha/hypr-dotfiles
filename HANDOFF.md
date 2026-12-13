# HANDOFF: Bloom menus, dock menu fix, uniform bar glass

**Status: plan written, no code yet.** Plan: `ags/docs/superpowers/plans/2026-12-13-bloom/README.md`
(gitignored, on this machine only). Beside it: `kit.md` + `tasks/` (one brief per subagent) and
`design.md` (main session only). Agent types `bloom-ui` (Sonnet, medium) and `bloom-ui-high` (Sonnet,
high) are in `ags/.claude/agents/`, also local only.
The previous note (fonts, complete) is in git history.

## Goal
Make every AGS popover and context menu lively in the "Bloom" style the user picked, fix the dock
menu covering the dock and being unclear, and make the bar's Liquid Glass uniform at scale 1.5.

## Done
- Current menus captured; three directions mocked; user chose C (Bloom), all popovers included,
  bounce/scale allowed, Sonnet subagents where they gain.
- Causes found for the clock pill shifting and the dock overlap (plan › Findings).

## Open bugs (none fixed)
- Dock menu / dock settings overlap the dock: anchored to the clicked rect, not the magnified dock.
- Bar at 1.5: a long window title pushes the clock pill 38px off centre (`GtkCenterBox`).
- Bar at 1.5: merged pills have pinched necks (smooth-min between capsules that only touch).

## Remaining
1. Plan task T0 (worktree), then T1 (Bloom kit + power menu) in the main session.
2. Then the briefs, by the plan's table. Spawn prompts name only the brief and `kit.md`: the user
   wants each UI subagent to read nothing else.

Waiting on the user (don't block; defaults stand):
- Bar merge style: one seamless capsule (default) or never merge, constant gap.
- "I have to wait to know what I should click" was read as unclear affordances, and also covered
  by instant opening. Correct if they meant something else.
- Told in chat: popovers lose Liquid Glass under Bloom; the bar keeps it.

## How to verify
`cd <worktree>/ags && npm test`; screenshots in the nested lab (commands in the plan › Lab).

## Cleanup / state
Lab stopped. No temporary system state. No uncommitted changes. Live shell untouched.

## Gotchas
- AGS loads from the live `~/.config/ags`: work in `~/Projects/config-bloom`, never restart the
  user's shell.
- Branch `dock` (worktree `~/Projects/config-dock`, next T13) is now behind `main`: rebase it first.
- One lab at a time, so subagents must not run it. Never switch to Claude's Hyprland workspace.
