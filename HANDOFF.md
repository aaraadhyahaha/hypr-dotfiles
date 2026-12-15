# HANDOFF: open work on the AGS shell

Repo root is `~/.config`; the shell is `ags/`. The Control Center revamp is committed on `main`.

## Open
1. **Open/close animations feel underwhelming** (user, 2026-12-15). A grow-from-pill attempt was rejected and discarded:
   don't rebuild it. `58463ff` has since made the Control Center's glass and content enter as one piece; the user hasn't ruled on it here.
2. Bluetooth panel: about 10 logical px extra above its divider with one device. Two guesses failed; measure the
   allocated height of `List` (`Panel.tsx`) instead of guessing again.
3. Control Center minors, only when asked: panels wider than the grid; no back button in panels; raw
   "PipeWire ALSA [continuum]" stream name; pale slabs over a window in the light theme; the Wi-Fi snap may clip a taller (password) row.
4. Launcher: the calc error `12*)(` shows a selected "0" that Enter copies. Ask before fixing.
5. Merged bar pills over a half-light, half-dark wallpaper can be hard to read; the idle pomodoro "25:00" is faint on light glass.
6. Launcher render cost: about 12ms per frame and 51–66% of frames on time when last measured (2026-11-07). Numbers are in
   git: `git show f38a01a:ags/NATIVE_FEEL_PLAN.md`.
7. Dock T13 onwards is deferred: `ags/docs/superpowers/plans/2026-12-12-dock/README.md` (local only).
8. Glass rollout batch G: `ags/native/glass/HANDOFF.md`.

## How UI and motion work is done
Design happens outside the code: Penpot for static UI, a browser prototype (or Rive) for motion. Claude implements the exact
spec, and the user judges it on the real screen. Colours are matugen role names, never hex. Don't edit `glass.ts` without approval.

## Verify
`cd ~/.config/ags && npm test` · `npx --no-install sass --no-source-map style.scss >/dev/null`

## Gotchas
- Never click toggles, sliders, lock or power in the lab (`ags/scripts/dock-lab`): they act on the real system.
- Claude must not restart the live shell; the user does it with Super+Shift+R.
- Large text panels scale badly (20–55 ms/frame at fractional scale), so `ENTER.bloomLarge` only slides. Scaling a glass
  texture bakes the wallpaper into it.
- GTK emits `notify::visible` from `gtk_widget_hide`, so a deferred hide skips it.
- At 1.5 a new popup starts at surface scale 2, then 1.5 (`BarGlass.unscaled`). The native luminance measure samples at the
  last `set_origin`: push the origin before measuring.
- If `native/glass/glass-area.c` changes, don't `meson install` over `~/.local` while the live shell runs.
