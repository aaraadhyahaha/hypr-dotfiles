# HANDOFF: Control Center revamp committed; motion work discarded; new design workflow pending

Branch `cc-revamp` (not pushed; `main` = origin/main = `dcd5698`). Repo root is `~/.config`; the shell is `ags/`.
No phase plan file (this repo has no `composed-pondering-aurora.md`); the static-UI process is the `ui-review` skill
(`ags/.claude/skills/ui-review/SKILL.md`, rewritten 2026-12-15 to the short process). Surface id `cc`.
Brief and references: `ags/docs/ui-review/cc/`.

## State
- The tree is clean at `4311ca1` (this HANDOFF.md is committed after it). Build checks at that commit:
  `npm test` 415 pass, `scripts/ui-lint.sh` ok, sass ok. (`tsc --noEmit` has the old `set_highlight_platter` error only.)
- **The user asked to discard ALL uncommitted work and stop.** Gone on purpose: the grow-from-pill open/close
  (`grow.ts`, `growModel.*`, `GlassSurface` layer prop, `motion.ts` presets, recipe additions) and the Night Light
  pill fix. Do not rebuild them from memory; the user called the motion "absolutely horrendous".

## Done (committed)
- Liquid Glass modules and panels, Super+A, the four 2026-12-15 rulings, contrast floor (`LARGE_FLOOR` lightWorst 6, kept
  by the user, recorded in PRINCIPLES Precedents).
- Minors fixed in `4311ca1`: glyph flash (`glass.ts` gates every shape with `glass-pending` until its first measure; the CC
  now opens ~3-4 empty frames first), DND On/Off sub line, Wi-Fi list trims to whole rows and snaps to a row edge
  (`Panel.tsx` `List`, 90ms settle delay; instant jump, unverified by eye).
- `ui-review` skill rewritten: 2-case checks, one critic pass, no loop, FAIL lines for contrast.

## Open
1. **Night Light shifts the open CC sideways a few px once** (user report). Lead, never confirmed: the bar pill's night
   icon (`QuickSettings.tsx`, `<box visible={nightOn}>`) widens the pill and re-anchors the popover. A fix that looked
   right in code (not on screen): a `cc.ts` `pillNight` state, frozen while the CC is open. Cannot be reproduced in the
   lab: Night Light runs `pkill -x hyprsunset` on the REAL system.
2. **Open/close animations are underwhelming "throughout"** (user). Today the glass CC opens with only the lens ramp and
   hides on close. A grow-from-pill attempt cost ~440K tokens and was rejected. Needs the new workflow below.
3. Bluetooth panel has ~10 logical px extra above its divider with one device; two guesses failed (empty label out of the
   tree, then into the `List` box). Needs a measurement of `List`'s allocated height, not another guess.
4. Unasked minors: panels wider than the grid; no back button in panels; raw "PipeWire ALSA [continuum]" stream name;
   light-theme modules over a window are pale slabs; Wi-Fi snap may still clip a taller (password) row.
5. Launcher: calc error `12*)(` shows a selected "0" that Enter copies (P6); ask before fixing.

## Remaining (in order)
1. **The user's new workflow for UI and motion (agreed in outline, not started):** design in an external tool, then
   Sonnet-medium agents only implement exact specs. Decided: Penpot (free, official MCP) for static UI; a browser
   (HTML/CSS) prototype, or Rive, for motion, because durations and cubic-beziers copy straight into `MOTION`/`EASE`.
   Mechanisms to settle: (a) the bridge from design to a text spec; (b) colours as matugen role names, never hex
   (`colors.scss` is generated from the wallpaper); (c) the glass is a native shader, treat it as a black box with
   timing parameters; (d) a short capability sheet of what the renderer can animate (scale, x, y, opacity, layer fade/slide,
   pivot; no scaling large text panels, they re-rasterize at 20-55 ms/frame) and the compositor's own timing; (e) acceptance
   by measuring screen recordings frame by frame, not lab strips (the lab records ~25 fps and can't judge feel);
   (f) implementer briefs: one component or motion each, files named, a tool-use cap and stop rule, never edit `glass.ts`
   without approval; (g) a short motion skill, separate from `ui-review`.
2. **The user was adding Penpot's MCP** (Integrations page, MCP key). They run `claude mcp add --transport http penpot
   "<URL>"` in their own terminal (the URL holds a secret token: never ask for it, never put it in the repo or a
   shell command here), then restart Claude Code. Check `/mcp`, then do one small read to confirm. Unverified: whether
   the server needs a file open with its plugin connected.
3. The user offered a reference recording: `/home/aaraadhya/Videos/Recordings/rec_20261215_144846.mp4` (the CC open/close,
   real screen). Only measure it if they ask what to extract from it.
4. Only when asked: the Night Light shift fix, the Bluetooth gap by measurement, other minors.

## For the user to check on the real screen (CANNOT JUDGE)
Crispness on eDP-1; open/close smoothness and the ~3-4 empty frames before the CC shows (glyph gate); P6 latency; Super+A;
Wi-Fi scroll snap (jump vs twitch); bar glass without blur xray; whether Wi-Fi rows reorder under the pointer after the
silent rescan; whether the Bluetooth panel grows as devices appear; the `contrast` glyph (font reload needed).

## How to verify
- `cd ~/.config/ags && npm test` · `scripts/ui-lint.sh` · `npx --no-install sass --no-source-map style.scss >/dev/null`
- 2-case lab check (~1.5-2.5 min, new label each run): `PIPEWIRE_REMOTE=$XDG_RUNTIME_DIR/pipewire-0 scripts/ui-shots/run.sh cc -s 1.5 -w "sequoia.jpg pastel_layers.png" -m dark -l LABEL`
  (`cc-look` is the shorter recipe; `cc-widget` shoots over the user's desktop widgets; `launcher` exists too).
  Outputs in `~/.cache/ui-shots/<recipe>/LABEL/`. Use `runner` with Bash timeout 600000; never two lab runs at once.
- Read `contrast.txt` yourself: `cd ~/.cache/ui-shots/cc/LABEL && sort -k4 -n */contrast.txt | head`. A `runner` once reported
  "no problems" with four lines under limit. Crop rects before trusting a ratio.

## Cleanup / state
- No lab running, no temporary system state, nothing in `/tmp` or the scratchpad that is still needed.
- **The live shell may still run the discarded grow/Night Light code** (the user loaded it with Super+Shift+R to judge it).
  Tell the user to press Super+Shift+R to load the committed tree. Claude must not restart the live shell.
- The user may have added a `penpot` MCP server to their own Claude config (outside the repo).
- `~/Projects/inlay-icons` is committed (`a7226a1`, the `contrast` glyph); nothing uncommitted there.

## Gotchas
- Never click toggles, sliders, lock or power in the lab: they act on the real system (Night Light kills the real `hyprsunset`;
  DND via lab `gsettings` is safe). Without `PIPEWIRE_REMOTE` the lab has no audio.
- A subagent's "fixed" is not evidence: re-run the lab and open the strips and `contrast.txt` yourself. This session a
  Bluetooth fix and a glyph fix were reported done before they worked, and a motion regression (GTK emits
  `notify::visible` from `gtk_widget_hide`, so a deferred hide skips it) only showed in the next full run.
- Cost control: give agents a tool-use cap and a stop rule; a high-effort open-ended brief on the glass engine cost 440K tokens.
  Memories: `subagent-token-budget`, `ui-review-keep-short`, `motion-workflow`.
- Large text panels scale badly (20-55 ms/frame at fractional scale), so `ENTER.bloomLarge` only slides; scaling a glass
  texture bakes the wallpaper into it (jagged patches).
- At 1.5 a new popup starts at surface scale 2, then 1.5 (`BarGlass.unscaled`). The native luminance measure samples at the
  last `set_origin`: push the origin before measuring.
- A Claude Code safety check blocks `rm` on paths built from shell variables: write to new folders instead.
- If `native/glass/glass-area.c` changes, don't `meson install` over `~/.local` while the live shell runs.
- "Dark Mode on in light-theme shots" is the lab reading the real `~/.cache/theme_mode`, not a bug.
- The lab shows the user's real Wi-Fi/Bluetooth names in `~/.cache/ui-shots`: never publish those shots.
- `contrast` (lib.sh) is unreliable when a glyph fills over half its rect; recipe rects are fixed logical px read off the scale-1 shot.
