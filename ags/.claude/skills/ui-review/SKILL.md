---
name: ui-review
description: Review and improve one surface of the AGS shell (launcher, a popover, the bar, a desktop widget…) against PRINCIPLES.md, with lab screenshots, a fresh-eyes critic and before/after proof. Use for any UI/UX review, polish, redesign or "make this look better" request in ~/.config/ags.
---

# UI review loop

One surface per run. Pixels are the evidence; the user is the final judge of taste and feel.

**Keep it short.** The user found the long loop too slow (2026-12-15). The shape is: brief, one full before matrix,
fixes checked in 2 lab cases, one critic pass, one full after matrix for the user. No critic loop and no repeated
full matrices. Taste, conflicts and minors go to the user, not into the loop.

## 0. Brief (before touching anything)

Write `docs/ui-review/<feature-id>/brief.md` (FEATURE_MAP ID, e.g. `launcher`, `cc.wifi`):

- **Purpose:** one line. **Primary task:** the thing a user comes to do, and its keyboard path (P7).
- **References:** 1–3 images in `docs/ui-review/<id>/refs/`. If there are none, ask the user for them,
  or offer to collect some for them to pick (Mobbin MCP, Apple and GNOME apps). Never review without them.
- **States matrix:** every state the surface has (P10): rest, hover, pressed, on, selected, disabled,
  empty, one, many, overflow, long text, loading, error, open and close motion. Mark which the recipe covers;
  a state left out needs its reason (the critic treats an unexplained gap as a P10 finding).

Read `PRINCIPLES.md` whole, and only the `DESIGN.md` sections for this surface.

## 1. Before shots

Recipe: `scripts/ui-shots/recipes/<id>.sh`. Write it if missing, one `shot` per matrix state.
Helpers and safety rules are in `scripts/ui-shots/lib.sh`: never click the Control Center's toggles,
the power menu or caffeine, which act on the real system. Copy `recipes/launcher.sh` for the shape.

- After typing, call `settle` (800ms; `settle 900` for file search) before the `shot`, never a bare short
  `pause`: async rows and the selection droplet are caught mid-ramp otherwise.
- Every text state gets a `contrast NAME X Y W H` line after its shot: titles, subtitles, hints,
  placeholders, footer keys. Rects are logical px read off the scale-1 shot. The ratios land in
  `<case>/contrast.txt`; the critic quotes them, so no ratio is ever judged by eye. The recipe must print
  `FAIL` for any line under its limit (text under 4.5, glyphs and controls under 3), so nobody has to read
  files by eye to find them. Still read `contrast.txt` yourself after every run: a `runner` summary once said
  "no problems" when four lines were under limit. Quick table:
  `cd ~/.cache/ui-shots/<id>/<label> && sort -k4 -n */contrast.txt | head`.
- Rects are fixed pixels: after any layout change, crop each one out of its shot and look before trusting
  its ratio. A rect that has drifted onto other ink still returns a number.
- Hover with `hover X Y check || :`. A failed hover lands in `<case>/warnings.txt`; read it with the shots.
- Behaviour, which pictures can't show: assert it with `expect_layer NAME up|gone NAMESPACE`, which writes
  pass/FAIL lines to `<case>/behaviour.txt`. Cover at least:
  - P7: the brief's keyboard path, ending in the surface closing, and Esc closing it. Press Enter only on an
    action that is harmless in the lab (copying a calculation), never one that launches an app or runs a command.
  - P4: a second input mid-animation (`rec interrupt …` around open, close, open), then expect the final state.
    For motion findings, also check the surface works after `gsettings set org.gnome.desktop.interface
    enable-animations false` inside the lab.
  - P6: these tools can't time input to first frame (`rec`'s cut is approximate). Put latency on the
    user's CANNOT JUDGE list.

```sh
scripts/ui-shots/run.sh <id> -r HEAD -l before -w "<current wall> pastel_layers.png" -m "dark light"
```

This runs in the nested lab: nothing on the user's screen changes, and the live `colors.scss` is
never touched. Output: `~/.cache/ui-shots/<id>/before/` (cases, `compare/`, motion strips).
Run this full matrix through the `runner` subagent (it returns the output path and failures only). Tell it to
set the Bash timeout to 600000: the matrix takes longer than the 2-minute default.
Motion strips come from the first wallpaper of each scale and mode only; add `-a` when a finding
is about motion on a particular wallpaper. A single-case run has no `compare/`: open the case dir.
Open the compare sheets yourself before going on. A broken shot is a recipe bug: fix it first.

## 2. Critique

Spawn the `ui-critic` agent with a short prompt: the brief path (its `refs/` sit beside it), the shots dir,
and the `DESIGN.md` headings to read. Never give it the diff or source paths. Its report has five buckets:

- **MATERIAL / MINOR:** candidates for fixes. Check each against the shots yourself, and drop any that are wrong.
- **CONFLICTS:** stop and ask the user (AskUserQuestion), every time, even when the answer seems obvious.
  Name the principles, the concrete choice, and the winner the conflict order suggests. Record the ruling under
  PRINCIPLES.md → Precedents in the same change.
- **TASTE:** show the user, with shots; never act on it alone.
- **CANNOT JUDGE:** list it for the user to check on the real screen (motion feel, crispness on eDP-1).

Show the user the material list before implementing. Identity-level changes (layout, colour role, new
pattern) need 2–3 directions as shots, and the user picks one. A new kit pattern (a footer, a new row
kind, a new control) counts, even when the user already picked the reference style: the reference
says what kind of thing, not how it sits in this shell. The launcher's action footer skipped this; don't.

## 3. Implement, one fix at a time

- One finding per change. If delegating, use Sonnet (medium, high for hard parts) with a self-contained
  brief: files, lines, the finding, the principle. Keep tokens low.
- After each fix: `scripts/ui-lint.sh` (must pass), the tests of any `*Model.ts` you touched, then
  a quick shot of the affected state. Kit changes go to `DESIGN.md` in the same change (P8).
- Checks use exactly 2 cases, never the full matrix: sequoia at 1.5 dark plus one pastel wallpaper, e.g.
  `run.sh <id> -s 1.5 -w "sequoia.jpg pastel_layers.png" -m dark -l fixN` (about 1.5 min; add `-m "dark light"`
  only when the fix touches colour). Use a new label every run. Open the shot, `contrast.txt` and
  `behaviour.txt` yourself. Never run two lab runs at once.

## 4. After shots and re-review

```sh
scripts/ui-shots/run.sh <id> -l after <same -w/-m as before>
```

The full matrix (~6 min), run once at the end for the user, goes to the `runner` subagent: give it the exact command and a Bash timeout of
600000, and ask for only the output path and any failures (failed cases, `warnings.txt` lines, FAIL lines
in `behaviour.txt`). Then open the compare sheets yourself.

There is no critic loop. The one critic pass is step 2, on the before shots. Fixes are checked by you, in the
2-case runs of step 3, against `contrast.txt`, `behaviour.txt` and the shots you open. Run the critic a second
time only when the user asks, or after a layout-level change (new pattern, new layout); then pass both the
before and after dirs and `model: "sonnet"` (verify-only), and take its verdict once, with no further rounds.
Whatever is left (minors, taste) goes to the user as a list.

## 5. Hand to the user

Show the before and after compare sheets (paths in full) and the CANNOT JUDGE list. Say plainly what
was verified and what wasn't. Their verdict goes into PRINCIPLES.md Precedents or DESIGN.md, so taste
compounds. Commit only when asked.

## Never

- Say a surface looks good without having opened its shot this session.
- Restart or touch the live shell (`ags run`, `ags quit`) for a review. The lab is the only place.
- Fix taste items, or resolve a principle conflict, without the user.
- Review more than one surface per run.
