# AGS Shell — Feature Map

A lookup table from **feature → the exact files (and line ranges) that implement it**.
Name a section ID (e.g. `cc.wifi`, `desktop.frame.resize`) and only those files need to be opened.

- Line ranges are anchors as of 2026-10-25; they drift as code changes, so treat them as "start reading here".
- Every feature that has pure logic keeps it in a `*Model.ts` / `model.ts` / `*.ts` next to it, with a `*.test.ts` (`npm test`, Node's test runner). Change the model → run its test.
- Visual rules (tokens, motion, on-state, gotchas) live in `DESIGN.md`. This file only says *where* things are.

**How to use it:** find the section, open the files listed under **Code**, the partial under **Style**, and check **Touches** for anything else the change could ripple into.

---

## 0. Index

| ID | Feature | Main file |
|---|---|---|
| `core.app` | Startup, IPC requests, window list | `app.ts` |
| `core.motion` | `<Motion>`, `ENTER`/`LEAVE` presets, easing; motion token source | `widget/common/motion.ts`, `motionTokens.ts` |
| `core.glass-surface` | Liquid Glass wrapper for any panel/popover (regular/full) | `widget/common/GlassSurface.tsx` |
| `core.icons` | Inlay Symbols `<Icon>`, live wifi/bt/volume/battery glyphs | `widget/common/Icon.tsx`, `icons.ts` |
| `core.appicon` | App identity → themed app icon | `widget/common/appIcon.ts`, `appIconModel.ts` |
| `core.filedrag` | Drag a file row into any window | `widget/common/fileDrag.ts` |
| `core.styles` | Tokens, mixins, globals, matugen colors | `styles/_tokens.scss`, `_mixins.scss`, `_tracking.scss` |
| `svc.system` | CPU/RAM/disk/temp polls | `service/system.ts` |
| `svc.recorder` | wf-recorder screen recording | `service/recorder.ts` |
| `svc.pomodoro` | Pomodoro timer engine + history | `service/pomodoro.ts` |
| `svc.motion` | Motion tasks, read-only (session id in keyring) | `service/motion.ts`, `motionModel.ts` |
| `svc.timer` | Countdown timers (launcher `timer 10m`) | `service/timer.ts` |
| `svc.hypr` | Lua-first `hyprctl dispatch` helper | `service/hypr.ts` |
| `svc.privacy` | Which apps capture mic/camera/screen (AstalWp) | `service/privacy.ts` |
| `bar.shell` | Bar window & item order | `widget/bar/Bar.tsx` |
| `bar.glass` | Liquid Glass pills (native shader, wallpaper backdrop) | `widget/bar/glass/glass.ts`, `native/glass/` |
| `bar.workspaces` | Workspace pips, scratchpad, urgency | `bar/modules/Workspaces.tsx` |
| `bar.wintitle` | Focused window title | `bar/modules/WindowTitle.tsx` |
| `bar.datemenu` | Clock + bell, notification center, calendar | `bar/modules/DateMenu.tsx` |
| `bar.media` | Media pill + player popover | `widget/media/Media.tsx` |
| `bar.privacy` | Mic/camera/screen-in-use pill + popover | `bar/modules/Privacy.tsx` |
| `bar.recording` | Recording indicator | `bar/modules/Recording.tsx` |
| `bar.sysmini` | CPU/RAM readout + System popover | `bar/modules/SysMini.tsx`, `SysPanel.tsx` |
| `bar.screenshot` | Screenshot button + session toolbar | `bar/modules/ScreenshotBtn.tsx`, `screenshot/Toolbar.tsx` |
| `bar.battery` | Battery item + battery popover | `bar/modules/Battery.tsx`, `BatteryPanel.tsx` |
| `bar.pomodoro` | Pomodoro pill + popover + heatmap | `widget/pomodoropill/*` |
| `bar.tray` | System tray | `bar/modules/Tray.tsx` |
| `bar.caffeine` | Keep-awake (hypridle) toggle | `bar/modules/Caffeine.tsx` |
| `bar.power` | Power menu | `bar/modules/Power.tsx` |
| `cc.*` | Control Center (quick settings) | `widget/bar/quicksettings/*` |
| `notif.row` | One notification row (shared) | `widget/notifications/NotifRow.tsx` |
| `toasts` | Notification popups | `widget/toasts/Toasts.tsx` |
| `osd` | Volume/brightness/mic/caps/kbd OSD | `widget/osd/Osd.tsx` |
| `launcher` | App launcher, quick actions, calc/emoji/shell/web/files modes | `widget/launcher/Launcher.tsx`, `model.ts` |
| `files` | Fuzzy file search | `widget/files/Files.tsx` |
| `clipboard` | Clipboard history | `widget/clipboard/Clipboard.tsx` |
| `wallpapers` | Wallpaper picker | `widget/wallpapers/Wallpapers.tsx` |
| `shot.*` | Screenshot session (overlay + toolbar), capture, preview toast | `widget/screenshot/Screenshot.tsx`, `ShotMenu.tsx` |
| `overview.*` | Workspace overview with window previews | `widget/overview/Overview.tsx` |
| `desktop.*` | Desktop widgets, grid, edit mode, gallery | `widget/desktop/*` |
| `ext.hypr.shell` | AGS IPC keybinds + layer rules (blur, no-anim) | `~/.config/hypr/conf/shell.lua` |
| `ext.hypr.binds` | Window, workspace, scratchpad, media binds | `~/.config/hypr/conf/binds.lua`, `conf/float_place.lua`, `conf/float_memory.lua` |
| `ext.hypr.look` | Gaps, decoration, blur, layouts, animations | `~/.config/hypr/conf/look.lua`, `animations.lua` |
| `ext.hypr.session` | Monitors, env, autostart, input, window rules, idle/lock | `~/.config/hypr/conf/*.lua`, `hypridle.conf` |
| `ext.hypr.scripts` | Wallpaper + theme scripts, fontbench | `~/.config/hypr/scripts/*.sh`, `scripts/fontbench/` |

---

## 1. Core

### `core.app` — startup & IPC
- **Code:** `app.ts` (70 lines). `requestHandler` maps `ags request <cmd>` → toggle functions; `main()` calls `restoreTimers()` (`svc.timer`) and creates every window once (Desktop, one Bar per monitor, Toasts, Launcher, OSD, Wallpapers, Files, Screenshot, ShotPreview, Clipboard, Overview).
- **IPC commands:** `toggle-launcher`, `osd-brightness`, `toggle-wallpapers`, `toggle-files`, `screenshot`, `screenshot-full`, `toggle-shotmenu`, `toggle-clipboard`, `toggle-overview`, `toggle-datemenu`, `toggle-cc`, `toggle-widgets`, `glass …` (`bar.glass`), `glass-surface demo on|off | stats` (`core.glass-surface`), `bar-debug hover <class> on|off | caffeine on|off | popup <class> on|off|bounds | cc-page <page>` (`widget/bar/barDebug.ts`: drive bar states for captures; works with glass on or off).
- **Pattern for a new IPC command:** export `toggleX` from the widget (module-level `let toggleFn`), add one `if` in `app.ts`, bind it in `ext.hypr.shell`.
- **Also:** `style.scss` (only `@use` lines — add new partials here), `env.d.ts` (module typings), `tsconfig.json`, `package.json` (`npm test`).
- **Driving the live shell (what works for testing, Hyprland 0.56 Lua):**
  - **Open/close:** `ags request <cmd>`; **stacking:** `hyprctl layers -j` lists each level bottom → top, after `order` sorting.
  - **Keys:** `wtype -k Escape` (any keysym) reaches the focused surface, so focus and key handling can be checked.
  - **Pointer:** `hyprctl dispatch 'hl.dsp.cursor.move({x=640,y=670})'` (logical px; the old `dispatch movecursor X Y` is a Lua syntax error) moves it, but a warp sends GTK no motion/enter events, so it can't show which layer takes the pointer.
  - **Clicks:** none. `ydotool` needs `ydotoold`, which needs `/dev/uinput` (`root:input`); this user isn't in `input`, so the service dies (`start-limit-hit`). Pointer input (clicks, drags, hover) is a manual check.

### `core.motion` — animation system
- **Code:** `widget/common/motion.ts`
  - `MOTION` durations L18 · `LAYER_GONE` (wait out a layer window's fade before capturing) L22 · `bezier` (unclamped y, so overshoot works)/`EASE` L24–61 · `Pose` (incl. `rot`, degrees)/`Anim` types L63–84
  - Whole-layer slides (sheets from the top, OSD and screenshot toolbar from the bottom) are Hyprland's: `hypr/conf/shell.lua` layer rules `ags-sheets`/`ags-risers`; windows and workspaces in `hypr/conf/animations.lua`.
  - `Motion` GObject class (paint-time transform) L105–195
  - `ENTER` presets L199–218 · `settle`/`LIFT` L221–223 · `LEAVE` L225–230 · `onShow()` L233
- **Tokens:** `widget/common/motionTokens.ts` is the single source (`DURATIONS`, `COMPOSITOR`, `CURVES`). `npm run motion` (`scripts/motion.ts` → `motionTokensModel.ts`, tested by `motionTokensModel.test.ts`) generates SCSS `$dur*`/`$ease*` in `styles/_motion.scss` (forwarded by `_tokens.scss`) and `~/.config/hypr/conf/motion.lua`. Rules: `DESIGN.md › Motion`.
- **Touches:** every popover and layer window.

### `core.icons`
- **Fonts:** Inlay Symbols / Symbols Fill / Glyphs, built by `~/Projects/inlay-icons/symbols.py` (Material Symbols names; installed by its `build.py`); tokens `$font-symbols`, `$font-symbols-fill`, `$font-icon`. **Add a new icon name there first.**
- **Code:** `widget/common/Icon.tsx` (ligature label, `fill` variant) · `widget/common/icons.ts` (`wifiIcon`, `btIcon`, `volumeIcon`, `batteryIcon`).
- **Used by:** bar pill (`cc.pill`), battery, OSD, CC panels.

### `core.appicon` — whose app is this (themed Inlay icon)
- **Code:** `widget/common/appIcon.ts` — `appIcon(...hints): Gio.Icon | null`: the matching desktop entry's icon, else a theme icon named like a hint, else null (caller shows its fallback). Anything that shows an app's identity goes through it. **Model:** `appIconModel.ts` (`matchApp`: id, WM class, name, program). **Test:** `appIconModel.test.ts`.
- **Used by:** `notif.row`/`toasts`, `overview.ui`, `cc.audio` mixer, `bar.privacy` rows, `bar.media` + `cc.media` cover fallback. Launcher quick actions name app icons directly. Theme: `~/Projects/inlay-icons` (set by `theme-apply.sh`); `bar.tray` uses `inlayAppIcon` (Inlay tiles only). File-type icons come from the theme itself.

### `core.glass-surface`: Liquid Glass beyond the bar
- **Code:** `widget/common/GlassSurface.tsx` (`<GlassSurface mode="regular"|"full">`, `glassSurfaceRequest`: `ags request glass-surface demo on|off | stats`). The engine is `BarGlass` in `widget/bar/glass/glass.ts` with `{ kind: "surface" }` (`wantedSurface`, `measureRegular`, `setMode`, `reset`, `layerOrigin`, `wallHint`). The guarded import is `widget/bar/glass/lib.ts`. Pure logic: `glassModel.ts` (`itemHighlight`, `surfaceHighlightRect`, `nestedRadius`, `regularGlass`). Config: `GLASS.surface`. Shader param `refract` (0 = regular). Styles: `styles/_glasssurface.scss`.
- **Rollout:** `native/glass/HANDOFF.md` › Glass rollout (one element per step).

### `core.surface`
- **Code:** `widget/common/surface.ts` — `surfaceTop()`: top margin (16% of monitor height) for launcher, files, clipboard.

### `core.filedrag` — drag a file row into any window
- **Code:** `widget/common/fileDrag.ts` — `attachFileDrag(row, path, { begin, end(dropped) })`: `Gtk.DragSource`, COPY only (a drop never moves the file); content is `text/uri-list` (`uriList` in `filesModel.ts`) + `text/plain;charset=utf-8` path; drag icon is a static 48px themed-icon paintable (`fileIcon`), so the compositor moves it and AGS does no per-frame work. `drag-cancel` → `end(false)`.
- **Callers' contract:** rows activate on `released` (a drag claims the press); `begin` hides the card (`close()`; hiding the source window mid-drag is fine); `end(true)` leaves it closed; `end(false)` re-shows it (Hyprland slides it back down) without `open()`'s reset; hover doesn't change the selection while dragging.
- **Used by:** `files`, `launcher` files mode.

### `core.styles`
- `colors.scss` — **generated by matugen**; edit `~/.config/matugen/templates/ags-colors.scss` instead.
- `styles/_tokens.scss` — spacing, radii, type, state layers; forwards the generated `_motion.scss`, semantic colors (`$panel-bg`, `$card-bg`, `$edit-scrim`…).
- `styles/_tracking.scss` — **generated** by `npm run tracking` (`scripts/tracking.ts` → `widget/common/trackingModel.ts`, tested by `trackingModel.test.ts`) from the installed SF Pro fonts' `trak` tables: `$tracking-text`/`$tracking-display`, whole px size → letter-spacing. Read only by `text-size()`.
- `styles/_mixins.scss` — `text-size`, `flat-button`, `interactive`, `tile`, `on-state`, `panel`, `field`, `track`, `glass-*`, `notif-text`.
- `styles/_base.scss` — globals: `.icon`, `.glyph`, `.sep`, `.pulse`.

---

## 2. Services (`service/`)

### `svc.system` — system readings
- **Code:** `service/system.ts` — `read()` helper, `cpu` (1s), `ram`/`ramGb` (2s), `disk` (30s), `temp` (3s) polls; `zones` = thermal zone paths. Polls only run while subscribed.
- **Model:** `service/systemModel.ts` — `cpuSample`, `cpuUsage`, `memUsage`, `memUsedGb`, `tempFraction`, `procStat`, `topProcs`, `fmtBytes`, `cpuName`, `sparkHeights`. **Test:** `systemModel.test.ts`.
- **Used by:** `bar.sysmini`, `cc.stats`, `desktop.w.system`.

### `svc.recorder` — screen recording
- **Code:** `service/recorder.ts` — `recording`/`elapsed` state, `fps` (next recording's constant rate, 0 = wf-recorder's variable default → `-r`) / `recFps` (running one's), `startRecording({geometry, audio})`, `stopRecording` (SIGINT), `toggleRecording`, `fmtElapsed`. Output: `~/Videos/Recordings/rec_<stamp>.mp4`.
- **Used by:** `bar.recording`, `cc.tiles` (Record), `bar.screenshot` toolbar (video mode).

### `svc.pomodoro` — timer engine
- **Code:** `service/pomodoro.ts` — singleton `pomodoro`.
  - Types L3–41 · persistence `load`/`save` L52–76 (`~/.local/share/pomodoro/data.json`)
  - getters `settings`/`days`/`today`/`streak`/`fraction` L116–145
  - controls `toggle`/`start`/`pause`/`reset`/`skip`/`setTask` L148–188 · `startFocus(mins?, task?)` (one-off focus length, used by the launcher) L189 · `setSettings` L200
  - `persist`/`restore` (survives restarts via wall-clock end) L209–246
  - `tick` L263–277 · `advance` (phase change, day stats, notify-send + paplay) L279–310
- **Used by:** `bar.pomodoro`, `launcher` (`pomo`/`focus` actions).

### `svc.motion` — Motion tasks (read-only, GET only)
- **Code:** `service/motion.ts` — `motionTasks`, `motionProblem` (`no-token`/`auth`/`offline`/`error`) state. `refreshMotion()` (Soup 3): `GET /api/agenda?days=14` on the deployed worker with the owner's `__Host-sid` cookie from libsecret (`service motion`, generic schema, `DONT_MATCH_NAME`); `useMotion(live)` starts a 5-min refresh that skips while the desktop is hidden and catches up when it shows; `openMotion(path)` → `xdg-open`.
- **Sign in:** `scripts/motion-login.sh` posts the password to `/oauth/login` and stores only the session id. Using it keeps it alive (30 d sliding).
- **Model:** `service/motionModel.ts` — `parseAgenda`, `byFilter` (overdue/today/upcoming against the local day), `dayLabel`, `dueLabel`, `FILTERS`, `AGENDA_DAYS`. **Test:** `motionModel.test.ts`.
- **API source:** `~/Projects/motion/worker/src/{services/agenda.ts,api/views.ts,auth/session.ts}`.
- **Used by:** `desktop.w.motion`.

### `svc.timer` — countdown timers
- **Code:** `service/timer.ts` — `timers` state L14; wall-clock ends persisted to `~/.local/share/ags/timers.json` (`save`/`load` L18–36), so they survive restarts and suspend; `ring` (notify-send + paplay `complete.oga`, "late" if it ended while ags was down) L46; `addTimer(secs, label)` L70; `cancelTimer(id)` L78; `restoreTimers()` L83 (called in `app.ts`).
- **Model:** `service/timerModel.ts` — `Timer` type, `fmtSpan`, `fmtLeft`, `fmtClock`, `splitDue`, `sanitize`, `timerTitle`. **Test:** `timerModel.test.ts`.
- **Used by:** `launcher` (`timer 10m tea` starts one; bare `timer` lists running ones, Enter cancels).

### `svc.hypr` — dispatch helper
- **Code:** `service/hypr.ts` — `hyprDispatch(lua, legacy)`: Lua `hl.dsp.*` first, legacy `hyprctl dispatch` fallback (AstalHyprland's own dispatch is broken on Hyprland ≥ 0.55).
- **Used by:** `overview.hypr`.

### `svc.privacy` — apps capturing mic / camera / screen
- **Code:** `service/privacy.ts` — `privacy` state L14; `update(gone?)` L51 rebuilds it from `audio.recorders` + `video.recorders` (minus a node being removed) and only sets it when the value changed. Signal-driven, no polling: recorder/source/mic added/removed, per-node `notify::` via `watch`/`unwatch` L67–75 (recorders `RECORDER` L77, mics `mute`/`is-default`), `default-microphone`. `targetOf` L20 resolves a stream's target from `targetSerial` or the `target.object` prop (serial or node.name). `audioStream` L36: a speaker target or `stream.capture.sink` marks desktop-audio `monitor`; otherwise the target mic (else the `isDefault` entry of `microphones`) gives `muted`. `videoStream` L45: target in `video.sources`, else `guessSource`. The shell's own streams drop out by `ownPid` L12. `toggleMicMute()` L98.
- **AstalWp gotchas (0.1):** `Node.state` never leaves CREATING, so running/paused can't be told; `targetSerial` reads 0 when unset and ignores `target.object`; `defaultMicrophone` is a separate object from its `microphones` entry and can lag on `mute`.
- **Model:** `service/privacyModel.ts` — `Source`/`Stream`/`Privacy` types, `IGNORE` L34 (cava, pavucontrol, easyeffects, wf-recorder), `isCamera` L41 (v4l2/libcamera/role Camera), `guessSource` L47 (the camera, only if every video source is one), `classify` L54 (skips own pid and monitor capture; non-camera video → screen), `summarize` L60 (per-app dedupe, `level` screen > camera > mic, `micMuted` = every mic stream muted), `samePrivacy` L87. **Test:** `privacyModel.test.ts`.
- **Used by:** `bar.privacy`.

---

## 3. Bar (`widget/bar/`)

### `bar.shell` — bar window & layout
- **Code:** `widget/bar/Bar.tsx` — layer window (`namespace="bar"`, exclusive, top). `GLASS.enabled` (`glass/config.ts`) picks the layout; `startItems()`/`endItems()` are shared. **`ClassicBar` (flag off):** 48px, one `centerbox.body` (start box, center DateMenu + Media, end box), window class `Bar [editing]`. **`GlassBar` (flag on, default):** a transparent 50px strip. An `<overlay>`: the Glass.Area (or a plain `.glass-base` box without gi://Glass), the edit-mode `.scrim`, then the content centerbox. Three `.glass-pill` capsules (40px, centred): start (launcher, Sep, Workspaces, WindowTitle), clock (DateMenu), status (Privacy, Recording, SysMini, ScreenshotBtn, Battery, Sep, PomodoroPill, QuickSettings, Sep, Tray, Caffeine, Power); Media is its own pill just left of the clock, in the start slot (halign end), so the clock alone is centred and doesn't move when media appears; the window title and media labels ellipsize to make room. The start slot has no spacing or margin, so a long title reaches the media pill or the clock and the pills fuse. Window class `Bar liquid glass|material [editing]`.
- `widget/bar/common/Sep.tsx` — bar separator.
- **Style:** `styles/_bar.scss` — window, classic `window.Bar:not(.liquid)` body + edit scrim, shared `.body` icon sizes, then the glass block (`.glass-base`/`.glass-area`, `.scrim`, `.liquid .body`, `.glass-pill` + `.material` fallback) at the top; then shared item shape & state, wintitle, workspaces, clock, battery, sysmini, recording/privacy pills, separators, QS pill, caffeine, pomodoro pill.

### `bar.glass` — Liquid Glass pills (default: `GLASS.enabled = true`, tag `liquid-glass-v1`)
- **Flag:** `GLASS.enabled` in `glass/config.ts`. Off: no `gi://Glass` import, no `BarGlass`, no wallprep. Install steps: `native/glass/HANDOFF.md` › How to verify. Launcher copy: `native/glass/ags-launcher.sh` (→ `~/.local/bin/ags`).
- **Native helper** `native/glass/` (C, `gi://Glass`, installed to `~/.local` by `rebuild.sh`; the `~/.local/bin/ags` wrapper sets `GI_TYPELIB_PATH`/`LD_LIBRARY_PATH`): `glass-area.c` — `Glass.Area`, a GtkWidget with its own GdkGLContext rendering at true physical px (fractional scale). `FRAG_SRC`: smooth-min union of squircle SDFs, bezel height h(t)=(1−(1−t)⁴)^¼, Snell refraction (IOR, thickness), inward displacement, chroma, adaptive tint, clear-variant dim, inner edge shade, thin directional specular rim, outer shadow; opaque near pills (composited against the known backdrop), transparent elsewhere. `PARAM_NAMES` = the tunable names. Renders only when a setter changed a value. Debug: `pattern` param, `debug` property gates `texture`, `GLASS_TRACE=1` logs dirty reasons.
- `native/glass/wallprep/` (Rust, awww's Cargo.lock) — `glass-wallprep` writes `~/.cache/ags-glass/<output>.glw`: the exact pixels awww shows (decode + crop/fit/no/stretch + its filter).
- **TS:** `widget/bar/glass/config.ts` — `GLASS`, every tunable (shader params, tint, motion, wallpaper timing); `SPLITS_FROM`. `glass.ts` — `BarGlass`: guarded `import("gi://Glass")`, `track(name, widget)`, rects read on the frame clock's `layout` (after), content resizes snap (one render), springs only for split/merge/appear/press, lens ramp-in, press via a capture-phase `EventControllerLegacy`, `request()` = `ags request glass …` (identity, reset, preset, param, variant, hide/show, content on|off, reload, press, split, ghost, probe, stats). **Highlights** (section `// ---- highlights`): `scan()` (debounced idle) finds each pill's buttons and wires `state-flags-changed`/`notify::css-classes`/popover `notify::visible`; `wanted()` maps item state → highlight (ws pip droplet, `on` accent, hover, open, cc well + energy, date menu → clock pill energy); `refreshHighlights()` (high idle) retargets/ramps; `inkFor()` sets `hl-ink-*`. `stats` also reports `presented` (wp_presentation intervals of the last animation: the real frame metric), `cost` (main-loop ms per phase), `gpu` (`GLASS_TIME=1 ags run`: GPU timer queries) and `probe` (`glass probe [ms]`: longest main-loop block). Shader: per-shape bezel (`round-bezel`: round shapes are almost all bezel), `saturation`, `energy`/`energy-rim`, highlight uniforms `u_hr/u_ha/u_hb` (`set_highlight`), analytic SDF gradients (one union evaluation per refracted sample). `backdrop.ts` — awww query/cache, `prepare()` runs wallprep, `watchBackdrop()` reloads after awww's cache write + transition.
- **Model:** `glass/glassModel.ts` (`parseAwwwQuery`, `physicalDim`, `parseAwwwCache`, `lightGlass`, `busyFrost`, `stepSpring`, `settleDelay`, `highlightRect`, `highlightInk`, `stepDroplet`/`edgesOf`/`rectOfEdges`, `dropletShape`). **Test:** `glassModel.test.ts`.
- **Style:** `_bar.scss` — glass section (`.glass-pill`, `glass-ink`, `.glass-accent`, `window.Bar.liquid.glass` highlight overrides).
- **Live checks:** `native/glass/tests/live/` — `smoke.sh` (pixel-exact pattern), `identity.sh` (optics off = bare wallpaper, 0 mismatches), `testwall.sh` (stripes/text wallpaper), `compare.py`, `capture-presets.sh`, `capture-highlights.sh OUTDIR TAG` (one bar capture per highlight state, glass on or off).

### `bar.workspaces`
- **Code:** `bar/modules/Workspaces.tsx` — refresh on Hyprland signals L16–35, urgency tracking L29–34, scroll-to-switch L51–59, pips L60–66, scratchpad (`special:magic`) button L67–74. Dispatches Lua `hl.dsp.*` via `hyprctl dispatch`.
- **Model:** `bar/modules/wsSlots.ts` (`slots`, `pruneUrgent`). **Test:** `wsSlots.test.ts`.
- **Style:** `_bar.scss` L113–155.

### `bar.wintitle`
- **Code:** `bar/modules/WindowTitle.tsx` — "class — title". Classic bar: `maxWidthChars={0}` + hexpand, so it fills the start half up to the centre pills and ellipsizes rather than pushing them off centre. Glass bar: capped at `maxWidthChars={48}` so a long title can't stretch the start pill toward the centre. **Style:** `_bar.scss` L97–112.

### `bar.datemenu` — clock, bell, notification center, calendar
- **Code:**
  - `bar/modules/DateMenu.tsx` — bar item (Clock · Sep · bell + count) L47–59; popover: header with DND + Clear L64–80, empty state, grouped list via `<For>` L87–120, calendar L123. `toggleDateMenu` export L13–14. Relative times tick only while open L29–37.
  - `bar/modules/Clock.tsx` — `date +%H:%M` / `'%a %-d %b'` polls.
  - `bar/modules/DateCalendar.tsx` — month grid, chevrons, scroll to flip months, `reset()` on open.
- **Model:** `widget/notifications/model.ts` (`groupByApp`, `relTime`); `widget/desktop/dates.ts` (`monthGrid`, `isoDay`).
- **Uses:** `notif.row`.
- **Style:** `styles/_notifications.scss` — date menu panel L65–180, calendar L181–end; clock in `_bar.scss` L156–162.

### `bar.media` — media pill & popover
- **Code:** `widget/media/Media.tsx` — `Card` (cover, title/artist, seek slider, shuffle/prev/play/next/repeat) L14–133; bar pill + persistent popover, re-picks player on status change L135–234. `coverCss.ts` — cover-art background (crops 16:9 art to the square tile; shared with `cc.media`).
- **Model:** `widget/media/model.ts` (`fmtTime`, `pickPlayer`). **Test:** `model.test.ts`.
- **Style:** `styles/_media.scss` — pill L5–24, card L25–71, seek L72–108, controls L109–end.
- **Related:** CC mini player is separate → `cc.media`.

### `bar.privacy` — mic / camera / screen in use
- **Code:** `bar/modules/Privacy.tsx` — menubutton visible while `svc.privacy` `level !== "none"`; class `privacy <level> [muted]`; pulsing dot + one icon per active kind. Popover (`qs-pop` + `<Motion>`): one row per app (`.privacy-row`, kinds in `.privacy-kinds`) + Mute/Unmute microphone `menu-item`.
- **Style:** `_bar.scss` L175–191 (pill shape shared with `bar.recording`), L202–247; `$privacy-kinds` map tints screen `$error`, camera `$tertiary`, mic `$primary`; `.mic.muted` greys and stops the pulse.
- **Touches:** `bar.recording` (wf-recorder is ignored here so they don't double up).

### `bar.recording`
- **Code:** `bar/modules/Recording.tsx` — visible only while `svc.recorder` records; click stops; tooltip shows the recording's fps. **Style:** `_bar.scss` L175–200 (shape shared with `bar.privacy`).

### `bar.sysmini` — CPU/RAM readout + System popover
- **Code:**
  - `bar/modules/SysMini.tsx` — readout (`cpu`, `ramGb`), popover starts/stops sampling on show/hide.
  - `bar/modules/SysPanel.tsx` — own sampler (`start`/`stop`/`step`) L79–118: CPU history sparkline (32 bars), memory, temperature, disk meters, top 3 processes.
- **Model:** `service/systemModel.ts` (`barPercent`: the bar's fixed-width CPU value).
- **Style:** `_popovers.scss` L330–end (`.sys*`); readout `_bar.scss` L168–174.

### `bar.screenshot` — screenshot button + session toolbar
- **Code:** `bar/modules/ScreenshotBtn.tsx` — plain button → `openShot()` (stops a running recording instead). `widget/screenshot/Toolbar.tsx`: mode (region/window/screen, exported `mode`/`setMode` state the overlay redraws on), photo/video, mic, fps (video only), timer, Capture. `capture()` L26–37: `shotTarget()` → `closeShot()` → delay → `screenshotGeometry` / `startRecording`.
- **Model:** `widget/screenshot/model.ts` (`TIMERS`, `nextTimer`, `timerLabel`, `FPS`, `nextFps`, `fpsLabel`, `windowGeometry`, plus the session geometry: `hitTest`, `dragRect`, `CURSOR`, `defaultRect`, `geometry`, `windowAt`, `physicalCrop`). **Test:** `model.test.ts`.
- **Calls into:** `shot.capture` (photo), `svc.recorder` (video).
- **Style:** `styles/_screenshot.scss` (`.tb*`, `.mode`, `.kind`).

### `bar.battery` — battery item & popover
- **Code:**
  - `bar/modules/Battery.tsx` — icon + %, low = pulse; popover refreshes profile on show.
  - `bar/modules/BatteryPanel.tsx` — power profiles via `powerprofilesctl` L11–24, L77–96; UPower D-Bus battery device (health, cycles, charge-limit toggle, watts) L26–75; layout L98–142.
- **Model:** `bar/modules/batteryModel.ts` (`dur`, `batteryStatus`, `health`, `watts`). **Test:** `batteryModel.test.ts`.
- **Style:** `_popovers.scss` L267–329 (`.batt*`); bar item `_bar.scss` L163–167.
- **Related:** CC footer also shows battery → `cc.footer`.

### `bar.pomodoro` — pomodoro pill & popover
- **Code:**
  - `widget/pomodoropill/PomodoroPill.tsx` — state bridge from `svc.pomodoro` L11; `Ring` drawing L22–66; `Stepper` (settings ±) L67–96; pill + popover (big ring, phase, task entry, reset/play/skip, steppers, stats) L97–222.
  - `widget/pomodoropill/PomodoroStats.tsx` — `Streak` L13–26, `Heatmap` (18×7 weeks, animated) L45–131.
- **Model:** `widget/pomodoropill/model.ts` (`sessionOf`, `HEAT_*`, `heatCell`, `heatAlpha`). **Test:** `model.test.ts`.
- **Style:** `styles/_pomodoro.scss` (popover); pill colors `_bar.scss` L227–end.

### `bar.tray`
- **Code:** `bar/modules/Tray.tsx` — AstalTray items, hides nm-applet/network/blueman (`HIDDEN` L6), left-click activate, right-click menu. **Style:** `_bar.scss` (`.tray`), menus `_popovers.scss` L26–36.

### `bar.caffeine`
- **Code:** `bar/modules/Caffeine.tsx` — module-level `awake` state L7, shared with the launcher through the exported `caffeineOn()` L10 (`pgrep hypridle`, updates the state) and `setCaffeine(awake)` L19 (sets the state at once, kills/starts hypridle). The button re-checks every 30s (`watch` L26) to catch hypridle changed elsewhere; no per-second poll. **Style:** `_bar.scss` L222–226.

### `bar.power` — power menu
- **Code:** `bar/modules/Power.tsx` — `POWER` (Lock/Suspend/Log out/Restart/Shut down: icon, text, menu key, cmd, danger) L12–18 and `runPower(op)` L20, shared with the launcher; `openPowerMenu` export (used by CC header) L9; live key shortcuts in the menu below. **Style:** `_popovers.scss` L37–75.

---

## 4. Control Center (`widget/bar/quicksettings/`)

### `cc.shell` — pill, popover, page stack
- **Code:** `QuickSettings.tsx` — bar pill (night-light, wifi, bt, volume icons; scroll = volume, middle-click = mute) L31–46; popover with `Gtk.Stack` pages `cc` / `wifi` / `bt` / `audio` L47–89; CC section order L68–77.
- **Shared state:** `cc.ts` — `open`, popover handle, `closeCC`, `toggleCC`, `page`/`setPage`, `afterOpen(fn)` L21 (refresh once the open motion has played: spawns block ~3ms each), `readSys`/`listDir` sysfs helpers L25–46, `run()` (safe shell) L54, night light (`hyprsunset`, `NIGHT_K`=4000, `setNight`/`toggleNight`) L64–77, airplane (sysfs `rfkill/*/soft`, `planeOn`/`checkPlane`/`setPlane`) L81–89. `setNight`/`setPlane` are also called by launcher actions.
- **Style:** `styles/_quicksettings.scss` L1–44 (panel + cards); pill `_bar.scss` L220–221 & L76–80.

### `cc.header`
- **Code:** `Header.tsx` — avatar, name, uptime (refreshed while open), buttons: Settings (`nwg-look`), Lock, Power (→ `bar.power`). **Style:** `_quicksettings.scss` L45–65.

### `cc.pair` — Wi-Fi / Bluetooth split buttons
- **Code:** `Pair.tsx` — `Half` (toggle + chevron → panel) L10–41, `Wifi` L43–67, `Bluetooth` L68–91. **Style:** `_quicksettings.scss` L66–118.

### `cc.tiles` — 3×2 toggle tiles
- **Code:** `Tiles.tsx` — Night Light, Do Not Disturb, Airplane (`rfkill`), Mic Mute, Screenshot, Record. `afterClose()` L36–39 hides the CC and waits `LAYER_GONE` before capturing. Night/airplane/grayscale logic lives in `cc.ts`. **Style:** `_quicksettings.scss` L119–138.

### `cc.sliders` — volume / brightness
- **Code:** `Sliders.tsx` — `SliderRow` L8–46, `Volume` (+ chevron → audio panel) L48–62, `Brightness` (read from sysfs, set with `brightnessctl`, hidden without backlight) below; exported `readBrightness()` L67 (null without backlight or brightnessctl) / `setBrightness(pct)` L76 (clamped 1–100; callers pop the OSD themselves via `showBrightness`) are shared with the launcher. **Style:** `_quicksettings.scss` L139–195.

### `cc.media` — mini player
- **Code:** `MediaMini.tsx` — playing player (else first), prev/play/next. **Style:** `_quicksettings.scss` L196–241.

### `cc.stats` — CPU/RAM/Temp sparklines
- **Code:** `Stats.tsx` — 12-bar history per reading, follows polls only while CC is open. **Style:** `_quicksettings.scss` L242–263.
- **Note:** `quicksettings/Stat.tsx` + `styles/_stat.scss` is a *different* component, used only by `desktop.w.system`.

### `cc.theme` — Dark / Light segment
- **Code:** `ThemeMode.tsx` — the segment, plus an icon-only Grayscale toggle at its end (`grayOn`/`toggleGray` in `cc.ts`: Hyprland `decoration:screen_shader` = `~/.config/hypr/shaders/grayscale.frag` via `hyprctl eval`, re-read on open since a config reload clears it). `theme.ts` holds state/paths (`MODE_FILE`, `IDX_FILE`, `WALL_FILE`, `readFileOr`, `themeMode`) and `setTheme(mode)` L22 (writes `~/.cache/theme_mode`, runs `~/.config/hypr/scripts/theme-apply.sh`), shared with the launcher `dark`/`light` actions. **Style:** `_quicksettings.scss` L264–279.


### `cc.footer`
- **Code:** `Footer.tsx` — battery % · time left · current power profile. **Style:** `_quicksettings.scss` L280–end.

### `cc.wifi` — Wi-Fi panel
- **Code:** `WifiPanel.tsx` — signal/security helpers L8–24, one row per SSID `networks()` L25–38, `Network` row with inline password prompt + connect L39–93, panel with rescan on show L94–142.
- **Building blocks:** `Panel.tsx` (`Panel`, `Row`, `Section`, `Sep`, `List`), `Switch.tsx`.
- **Style:** `_popovers.scss` L108–220 (`.pnl*`), switch L81–107.

### `cc.bt` — Bluetooth panel
- **Code:** `BluetoothPanel.tsx` — `deviceIcon` L9–20, `DeviceRow` (connect/battery) L30–63, panel, sort, discovery only while visible L64–118. **Style:** same as `cc.wifi`.

### `cc.audio` — audio panel
- **Code:** `AudioPanel.tsx` — `shortNames` L13–24, `outputIcon` L25–32, `DeviceRow` L33–49, per-app `AppRow` mixer L50–81, panel (outputs, inputs, apps) L82–112. **Style:** `_popovers.scss` L108–266 (mixer L221–266).

---

## 5. Notifications

### `notif.row` — one notification (shared)
- **Code:** `widget/notifications/NotifRow.tsx` — `safeMarkup` L12–21, icon `Tile` L22–38, row (app, summary, body, actions, dismiss / toast variant) L39–109.
- **Model:** `widget/notifications/model.ts` (`toastTimeout`, `relTime`, `groupByApp`). **Test:** `model.test.ts`.
- **Style:** `styles/_notifications.scss` L1–64; `_mixins.scss` `notif-text`.
- **Used by:** `bar.datemenu`, `toasts`.

### `toasts` — notification popups
- **Code:** `widget/toasts/Toasts.tsx` — `show()` builds a toast in its own root, timeout, slide-in/out & slot collapse L16–86; DND filter (critical still shows) L87–95; window (`namespace="toasts"`, top-right) L96–106.
- **Style:** `styles/_toasts.scss`.

---

## 6. OSD

### `osd`
- **Code:** `widget/osd/Osd.tsx` — glyphs L11–16, LED discovery L17–31, bar tween L47–63, `show`/`showText`/`present` L64–106, **volume** L107–125, **mic mute** L126–131, **caps lock / kbd backlight** (sysfs poll) L132–154, **brightness** (`showBrightness`, via `ags request osd-brightness`) L155–163, window (bottom) L164–182.
- **Model:** `widget/osd/model.ts` (`ledEvents`). **Test:** `model.test.ts`.
- **Style:** `styles/_osd.scss`.

---

## 7. Search-style cards (launcher family)

All three share the card/field/row look in `styles/_launcher.scss` and use `surfaceTop()`.

### `launcher`
- **Code:** `widget/launcher/Launcher.tsx` — frecency load/save L23–34; copy/web/calc/emoji/shell item builders L36–82; extra entries (Wallpapers, Search Files) L84–97; `fileItem` + files empty/loading rows L98–111; `MAX`, `LIST_H` (list max height = pane height), `RECENT_MAX`, `idOf` L113–119; `toggleLauncher(prefill?)` L120–121; preview pane `swapPane` (crossfade `ENTER.swap`) / `showPreview` (`Gio.Cancellable` per selection) / `setPane` (`.wide`) L148–188; `setSel` L191; `launch(item, "launch"|"alt"|"extra")` (frecency bump, `stay` rows keep it open) L204; `render(keep?)` L217 (keeps the selected row by `idOf`, re-measures the layer window so the card hugs the list); mode tab: `MODE_LABEL`/`PLACEHOLDER` L300, `setMode` (revealer + `ENTER.side`/`LEAVE.content`) L312, `setQuery` (a leading prefix becomes the tab) L329, `onText` L339; `calc` (debounce + `seq` guard, `qalc`) L346; `search` dispatch on `mode` L360–435 (apps branch: quick actions first unless `riskyPrefix`, then extras, apps, web fallback); `recentItem` L438; `filesSearch` (recent first, fd index merges in after 100ms, `seq` guard) L448–478; `open(prefill)` (resets per-open caches; `refreshActions()` waits out the open motion via `settle`, cancelled by `close`); `watchApps` (Gio monitors on XDG `applications` dirs → `apps.reload()`, no rescan per open) L488; keys L509–532 (Backspace on an empty field drops the mode tab, Shift+Enter `alt`, Alt+Enter `extra`, Ctrl+C copies a file row's path); window (`namespace="launcher"`) L504–end.
- **Modes:** `=` calc · `:` emoji · `>` shell (Shift+Enter runs in kitty) · `?` web · `/` files · otherwise apps. A prefix typed at the start becomes a mode tab left of the field (the field keeps only the query); Backspace on an empty field returns to apps (quick-action rows, auto calc row via `looksLikeMath`, "Recent Files" row, Google fallback row). `Super+.` opens with `:` prefilled (`ags request toggle-launcher :`).
- **Quick actions (apps mode):** grammar in `actionsModel.ts` `parseAction` L92 (commands resolve by 3+ char prefix, `bt`/`dnd` exact only; table `COMMANDS` L55):
  - `timer 10m [label]` / `timer 1h30 tea` / `timer 5 min tea` (`parseDuration` L12: `10m` `1h30` `90s` `1.5h` `1:30` bare = min) · `timer` alone lists running timers → `svc.timer`
  - `vol 30` / `vol +10` · `brightness 50` / `-10` · `mute` / `unmute` / `mic [mute|unmute]`
  - `wifi|bt|dnd|night|airplane|caffeine [on|off]` · `dark` / `light` / `theme dark`
  - `lock` `suspend`/`sleep` `logout` `reboot` `shutdown`/`poweroff` (prefix-matched session-enders rank below apps: `riskyPrefix` L176)
  - `play` `pause` `next` `prev` · `screenshot` · `record` · `pomo` (toggle) / `pomo pause|stop` / `focus` / `focus 25 [task]`
  - Rows: `actions.ts` `actionItems(intent)` L254 → per-kind builders (`toggleItems` L63, `volumeItems` L100, `brightnessItems` L118, `muteItems` L139, `themeItems` L155, `powerItems` L175, `mediaItems` L187, `timerItems` L201, `pomoItems` L218). Each shows the outcome before Enter (`level` meter, "ends 14:32"); missing tool/device → no row. `refreshActions()` L38 caches brightness + caffeine state on open. Calls the shared helpers in `cc.theme`, `bar.caffeine`, `bar.power`, `cc.sliders`, `cc.shell`, `svc.recorder`, `svc.pomodoro`, `svc.timer`.
- **Files mode (`/`):** `preview.ts` — `listRecent` (Gtk.RecentManager, existing local files, newest first) L42, `addRecent` L57, `fileIcon` L63, `loadPreview(path, scale, cancel)` L229 (image `FitPicture` decoded at display size L108–135, text first 40 lines L188, folder listing L208, else icon + details), `emptyPreview` L178, `PREVIEW_W` = 288 L26. Search/open helpers come from `files` (`searchIndex`, `indexFiles`, `isIndexing`, `openPath`, `showInFolder`). Keys: ↵ open, ⇧↵ show in folder, Ctrl+C copy path; drag a row → drop into any window (`core.filedrag`; a drop counts as recent via `addRecent`; `render` waits for the drag's end via `renderLater` so the dragged row isn't removed).
- **Logic:** `widget/launcher/model.ts` (pure: `Item` type L5–31 with `level`/`hint`/`alt`/`extra`/`preview`/`stay`, `Mode` + `takeMode` L33–46, `looksLikeMath`, `qalcExpr`, `cleanCalc`, emoji parse/search, frecency `bump`/`rank`, `webUrl`) · `actionsModel.ts` (above) · `filesModel.ts` (`matchTier`, `matchRecent`, `mergePaths`, `previewKind`, `looksBinary`, `firstLines`, `formatSize`, `relTime`, `itemCount`, `tildePath`, `fitSize`, `uriList`). **Tests:** `model.test.ts`, `actionsModel.test.ts`, `filesModel.test.ts`.
- **Data:** `widget/launcher/emojiData.ts` is generated by `gen-emoji.ts` (one-off Node script; commit the output). Frecency cache: `~/.cache/ags-launcher.json`.
- **Style:** `_launcher.scss` L73–end: `.lnch` L74, `.lnch.wide` + `.lnch-preview*` (pane, visual, code, details) L87–158, `.lnch-mode` tab L192, rows L206, `.lnch-level` meter L252, `.lnch-tile` L269.

### `files` — fuzzy file search
- **Code:** `widget/files/Files.tsx` — exported helpers shared with launcher files mode: `openPath` (`nautilus` for dirs, `xdg-open` for files) L19, `showInFolder` L24, `searchIndex(q, max)` (`fzf --filter` over the index) L28, `isIndexing` L39, `indexFiles()` (one `fd` run over `$HOME` → `~/.cache/ags-files.txt`, shared by concurrent callers) L40. Widget: row drag (`core.filedrag`) L117, `search` L145, `reindex` L166, `open` L177, window L191–end. Keys: ↵/click open, Esc close; drag a row → drop into any window.
- **Style:** `_launcher.scss` L9–72 (`window.Files`, `.ffsearch*`), `_files.scss`.

### `clipboard` — clipboard history
- **Code:** `widget/clipboard/Clipboard.tsx` — `parse()` cliphist list L18–28; copy (`cliphist decode | wl-copy`) L48–52; image thumbnails cached in `~/.cache/ags-clip` L70–80; list load L128–135; window L150–184.
- **Style:** `_launcher.scss` L9–72 (`window.Clip`), `_clipboard.scss`.

### `wallpapers` — wallpaper picker
- **Code:** `widget/wallpapers/Wallpapers.tsx` — source `~/Pictures/Wallpapers`, thumbs cached in `~/.cache/ags-wp` (240×135) L10–17; `listImages`/`texture` L30–64; grid `render()` + idle thumbnail fill L65–112; open/close L113–121; `apply()` → `~/.config/hypr/scripts/wallpaper-set.sh` L122–126; window L150–183.
- **Style:** `styles/_wallpapers.scss`.

---

## 8. Screenshot (`widget/screenshot/`)

### `shot.capture` — the screenshot session & capture
- **Behaviour:** GNOME-style. The dimmed overlay and the toolbar open together; nothing is captured until Capture / Enter / Space (Esc closes). Region: an editable rect (8 handles resize with flip-through, inside moves, outside redraws; a drag under 6px restores the previous rect), kept for the ags session. Window: the window under the pointer (starts on the focused one), a click locks it. Screen: outline only.
- **Code:** `Screenshot.tsx` `Screenshot()` L236–end — overlay `namespace="shot"` (no anim, no blur, keymode ON_DEMAND: EXCLUSIVE would take the pointer from the toolbar); window-mode `hyprctl clients/monitors -j` once per session (`loadWindows` L267); capture with `grab()` (full: `grim`; region/window: 1:1 `grim -o` cut by `magick` at `physicalCrop` pixels, since `grim -g` resamples on fractional scale) → `~/Pictures/Screenshots`, copy with `wl-copy`, then preview (`capture` L296); `openFn`/`closeFn`/`targetFn` L321–345; keys + motion/drag gestures L346–end.
- **Overlay drawing:** `Selection` L58–126 — dim + outline + handles + size label as GPU render nodes (`vfunc_snapshot`, `append_color`/`append_layout`); never a cairo `DrawingArea` (a full-screen CPU surface per drag frame stutters).
- **Exports:** `openShot`, `closeShot`, `shotTarget`, `screenshotRegion` (opens in region mode), `screenshotFull`, `screenshotGeometry` L28–47.
- **Style:** `styles/_screenshot.scss` (`window.Shot`).
- **Verify:** `ags request toggle-shotmenu` then `hyprctl layers -j` must list `shot` before `shotmenu` (toolbar on top); `wtype -k Escape` must close it (keyboard on `shot`). Clicking the toolbar can only be checked by hand (see `core.app`, driving the live shell).

### `shot.preview` — post-capture toast
- **Code:** `Screenshot.tsx` `ShotPreview()` L129–234 — thumbnail, Copy / Edit (`satty` if installed) / Open actions, slides in from the edge (`namespace="shotpreview"`).
- **Style:** `_screenshot.scss` (`.shot-toast`, `.shot-thumb`).

### `shot.toolbar` → see `bar.screenshot`.

### `shot.menu` — the session's toolbar window (Print key)
- **Code:** `widget/screenshot/ShotMenu.tsx` — `<Toolbar>` in a bottom-anchored overlay layer, `namespace="shotmenu"` (blurred), keymode NONE (`shot` has the keyboard). It stays above `shot` through the `order = -1` layer rule (lower = nearer the top) in `hypr/conf/shell.lua`. `toggleShotMenu` opens / closes the whole session ← IPC `toggle-shotmenu` in `app.ts`.
- **Style:** `_screenshot.scss` (`window.ShotMenu`).

---

## 9. Overview (`widget/overview/`)

### `overview.config`
- `Overview.tsx` L16–30 — `WORKSPACES` list (edit to taste), preview max size, `/tmp/ags-overview`, capture delay.

### `overview.hypr` — dispatch helpers
- `Overview.tsx` L35–48 — `focusWorkspace`, `focusWindow`, `closeWindow` on top of `svc.hypr` `hyprDispatch` (Lua-first with legacy fallback). Since that move, the code for the other `Overview.tsx` anchors below starts 3–15 lines earlier.

### `overview.capture` — window screenshot cache
- `Overview.tsx` L83–87 (state), L126–171 (`captureWorkspace`, queue, `switchGen`), L319–330 (`scheduleCapture` after workspace switches), L331–340 (cache reset on startup).
- **Model:** `widget/overview/shots.ts` (`addr`, `parseClients`, `captureTargets`, `mergeShots`, `captureStillValid`). **Test:** `shots.test.ts`.

### `overview.nav` — keyboard & hover selection
- `Overview.tsx` L172–225 (pointer arming, `NAV_KEYS`, `onKey`).
- **Model:** `widget/overview/nav.ts` (`initialSel`, `step`, `reconcile`, `hoverSel`, `pointerMoved`). **Test:** `nav.test.ts`.

### `overview.ui`
- `Overview.tsx` — `toggleOverview` (captures before mapping) L88–109, `GENERIC_APP`/`fit`, `WorkspaceCard` L228–254, `WindowCard` L255–318, window (`namespace="overview"`, full screen) L331–398.
- **Style:** `styles/_overview.scss`.

---

## 10. Desktop widgets (`widget/desktop/`)

Architecture & rules: `DESIGN.md › Desktop widgets`. Style: `styles/_desktop.scss` (section anchors below).

### `desktop.state` — edit mode & visibility
- **Code:** `state.ts` — `editing`/`setEditing`, `uncovered` (no tiled/fullscreen window), `live` = edit mode or uncovered.
- **Touches:** `bar.shell` (`.editing` scrim), every ticking widget.

### `desktop.layout` — grid model (pure)
- **Code:** `layout.ts` — constants `CELL`/`GAP`/`MARGIN`/`SPANS` L20–33; `gridFor`/`NOMINAL` L35–46; px↔cell L48–62; `fits`, `nearestFree`, `firstFree` L63–96; `nearestSize` L97–111; `reflow` L112–132; `adapt` (re-anchor onto another grid on a scale change, touching widgets as groups) L131–184; `makeId`, `serialize`, `parseExtent`, `parseLayout` L186–end.
- **Test:** `layout.test.ts`.

### `desktop.catalog` — widget kinds (pure)
- **Code:** `catalog.ts` — `CATEGORIES` L21–28; `CATALOG` (motion, clock, calendar, system, note, goal, countdown: name, category, sizes, default) L29–103; `entry`/`sizesOf`/`search` L106–112; `SIZE_NAMES`; `DEFAULT_LAYOUT` L118.
- **Test:** `catalog.test.ts`.
- **Adding a widget kind:** entry in `catalog.ts` + render (and optional editor) in `registry.ts` + file in `widgets/` + styles in `_desktop.scss`.

### `desktop.registry`
- **Code:** `registry.ts` — `RENDER` (kind → component), `EDIT` (goal, countdown), fallback label.

### `desktop.store` — persistence
- **Code:** `store.ts` — `~/.local/state/ags/desktop.json` (widgets + the grid they were arranged on); `load` (corrupt → `.bak` + default); `saved`/`extent` vs shown `items`; `setGrid` adapts without saving; debounced atomic `save`; API `setGrid`, `slotFor`, `add`, `move`, `resize`, `remove`, `setConfig`.

### `desktop.window` — the desktop layer
- **Code:** `Desktop.tsx` — `toggleEditWidgets` L20; `DesktopFixed` (measures surface → `setGrid`) L22–43; ghost slot L45–86; right-click desktop menu L87–116; frame sync with store L117–156; click on empty desktop L157–177; gallery drag-out proxy & drop L178–258; window (BOTTOM ↔ TOP in edit mode, keymode switch) L259–295.
- **Style:** `_desktop.scss` L1–18 (window/scrim), ghost L86–103, menus L104–123, proxy L568–end.

### `desktop.frame` — one widget card
- **Code:** `Frame.tsx` — types/`BLEED`/`THRESHOLD` L17–31; `blocksDrag` L33–46; content build per size L76–103; `place` L104–108
  - `desktop.frame.drag` — drag to move L109–155
  - `desktop.frame.resize` — corner handle L156–183
  - `desktop.frame.remove` — edit-mode badge L184–211
  - `desktop.frame.menu` — right-click menu (sizes, edit, remove) L212–277
  - `desktop.frame.lifecycle` — resize morph, reflow glide, dispose L278–336
  - `previewCard` (gallery miniature) L338–351
- **Style:** `_desktop.scss` card L19–34, affordances/handle/badge L35–85.

### `desktop.gallery` — widget gallery sheet
- **Code:** `Gallery.tsx` — `Scaled` miniature L20–58; `sampleConfig` L59–65; tiles per kind with size picker, click-to-add & drag L83–192; `refresh` (filter) L193–217; sidebar search + categories L218–291; fade while dragging L292–297.
- **Style:** `_desktop.scss` L484–567.

### Widgets (`widget/desktop/widgets/`)
Shared: `types.ts` (`WidgetProps`, `Config`), `common.ts` (`label`, `box`, `Ring`, `Meter`, `Bars`, `EmptyState`, `SeverityDot`, `onNewDay`), `draw.ts` (cairo `roundRect`/`ring`/`bars`, `canvas`, `tickWhile`, `tween`), `editor.ts` (`editorPopover`, `field`). Shared styles `_desktop.scss` L124–137, L163–237.

| ID | File | What | Style (`_desktop.scss`) |
|---|---|---|---|
| `desktop.w.clock` | `Clock.tsx` | S analog (sweeping second hand, `tickWhile`), M digital | L138–162 |
| `desktop.w.calendar` | `Calendar.tsx` | S date tile, L month grid (uses `dates.ts`) | L245–291 |
| `desktop.w.system` | `System.tsx` (+ `bar/quicksettings/Stat.tsx`, `_stat.scss`) | S four rings, M sparklines; polls only while `live` | L328–357 |
| `desktop.w.note` | `Note.tsx` | Sticky note, debounced save into config | L358–381 |
| `desktop.w.goal` | `Goal.tsx` | Vision image + title/caption; async cover decode; editor with file chooser | L382–447 |
| `desktop.w.countdown` | `Countdown.tsx` | Days until a date, ring; editor | L382–447 |
| `desktop.w.motion` | `Motion.tsx` | Filter chips with counts (Overdue / Today / Upcoming = next 13 days), scrolling task rows (dot red = overdue); row opens Motion (`svc.motion`) | L292–327 |
| `desktop.editor` | `editor.ts` | "Edit Widget…" popover | L448–483 |

- **Dates model:** `widget/desktop/dates.ts` (`isoDay`, `daysUntil`, `countdownLabel`, `progressBetween`, `monthGrid`). **Test:** `dates.test.ts`. Also used by `bar.datemenu`.

---

## 11. External integration (`ext.hypr.*`, `~/.config/hypr/`, outside this repo folder)

`hyprland.lua` is only `require("conf.<name>")` lines; each module is `~/.config/hypr/conf/<name>.lua` (Hyprland puts `~/.config/hypr/?.lua` on `package.path`). Apply with `hyprctl reload`, check `hyprctl configerrors`. A new module needs a `require` line in `hyprland.lua`.

### `ext.hypr.shell` — AGS keybinds & layer rules
- **Code:** `conf/shell.lua` (55 lines). `ags(cmd)` helper L5 → `ags request <cmd>`.
- **Keybinds → IPC, L7–21:** Super+Space launcher · Super+. launcher in emoji mode (`toggle-launcher :`) · Super+Shift+F files · Super+Shift+V clipboard · Super+W wallpapers · Super+G widgets · Super+Tab overview · Print → `toggle-shotmenu` (screenshot session) / Shift+Print `screenshot-full` · Super+Shift+R restart AGS · brightness keys → `brightnessctl` + `osd-brightness`.
- **Layer rules L23–55:** `ags-no-anim` (`shot`, so it vanishes before grim captures; `fontbench`) · `ags-blur` for `bar|desktop|launcher|files|clipboard|wallpapers|overview|toasts|osd|shotpreview|shotmenu` · `bar-blur-popups` for `bar|desktop`. **A new layer window needs its namespace added to `ags-blur`.**
- **Pairs with:** `core.app` (one `if` per IPC command), `core.motion` (AGS moves content, Hyprland fades the layer).

### `ext.hypr.binds` — window, workspace & media binds
- **Code:** `conf/binds.lua` (145 lines). Apps/session L7–11 (Super+Q kitty, Super+L lock, Super+T slate, Super+M exit via `hyprshutdown`) · Super+C/P/J close/pseudo/togglesplit L13–16.
- Super+V L18–104 toggles float. A newly floating window gets the size and spot remembered for its class (or the clear spot nearest it at that size); otherwise it goes in free space beside the other floats on its workspace: 75%, shrinking to 60%/45%/33% of the usable area (monitor minus `reserved` and `gaps_out`), else 33% at the least-overlap spot; existing floats never move. Placement is pure logic in `conf/float_place.lua` (`place(area, others, ratios, gap)`, `restore(area, others, saved, gap)`), tested by `lua conf/float_place.test.lua` from `~/.config/hypr`. Monitor size is in pixels, window size/position logical, so it divides by `scale`.
- Float memory: `~/.local/state/hypr-float-memory.tsv`, one `class<TAB>x y w h` line per class in fractions of the usable area (`conf/float_memory.lua`, `lua conf/float_memory.test.lua`). Hyprland has no move/resize event, so a float is saved on Super+V to tile, on focus loss and on close, and only if it changed from how Super+V left it. Only windows tagged `float-memory` by Super+V count: dialogs float on their own and share their app's class. The tag is on the window because `hyprctl reload` wipes Lua state.
- Focus Super+arrows L106–109 · Super+Ctrl+arrows L111–116 resize the active window by `step` (40px, repeating) · Super+LMB/RMB drag move/resize L118–120.
- Workspaces L122–129 (Super+[0-9] / Super+Shift+[0-9], Super+scroll) · scratchpad `special:magic` L131–133 (shown by `bar.workspaces`).
- Media keys L135–145 (`wpctl`, `playerctl`); the volume OSD comes from `osd` watching WirePlumber, not from these binds.

### `ext.hypr.look` — general, decoration, layouts, animations
- **Code:** `conf/look.lua` (50 lines) — gaps 6/12, border 0, `resize_on_border` + 15px `extend_border_grab_area` L9–12 (edges are grabbed in the gap), rounding 10, opacity 0.9/0.8, shadow, blur L32–39, dwindle/master/scrolling, misc.
- `conf/animations.lua` — registers the curves from the generated `conf/motion.lua` (`npm run motion` in `~/.config/ags`; never edit it), then per-leaf animations with `speed = ms / 100` (`fadeLayers*`/`fadePopups*` drive AGS layer opacity at `enter`/`exit`; windows at `window`, workspaces at `workspace`).

### `ext.hypr.session` — monitors, env, autostart, input, window rules
- `conf/monitors.lua` — one catch-all monitor at scale 1.25.
- `conf/env.lua` — Qt/cursor vars; `GDK_WAYLAND_DISABLE=ext_background_effect_manager_v1` L11 (GTK 4.24 blur fix; D-Bus-activated apps get it from `~/.config/environment.d/50-gtk-blur.conf`).
- `conf/autostart.lua` — `hyprland.start`: `ags run` L5 (the `~/.local/bin/ags` wrapper also sets `GDK_WAYLAND_DISABLE`), cursor, `hypridle`, nm-applet, polkit agent, cliphist watchers (feed `clipboard`), `wallpaper-init.sh`.
- `conf/input.lua` — keyboard, touchpad, 3-finger workspace swipe.
- `conf/rules.lua` — window rules: suppress maximize, XWayland drag fix, float+center pavucontrol/blueman/nm-connection-editor, `hyprland-run` placement.
- `hypridle.conf` — dim 150s, lock 300s, suspend 600s; `lock_cmd` L2 is just `hyprlock` (no AGS call after unlock). `bar.caffeine` kills/starts `hypridle`.
- `hyprlock.conf` — **generated by matugen**; edit `~/.config/matugen/templates/hyprlock.conf`.

### `ext.hypr.scripts`
- `scripts/theme-apply.sh [image]` — matugen (mode/index from `~/.cache/theme_mode`, `theme_idx`) + gsettings GTK/icon theme. Called by `cc.theme` and `wallpaper-set.sh`.
- `scripts/wallpaper-set.sh IMAGE` — starts `awww-daemon` if needed, writes `~/.cache/last_wall`, grow transition, then `theme-apply.sh`. Called by `wallpapers`.
- `scripts/wallpaper-init.sh` — autostart: restore `last_wall` with no transition.
- `scripts/fontbench/fontbench.py [--hold [s]] [--only A,D]` — font-rendering A/B bench: one GTK4 layer-shell card per `configs.json` entry (own env / fontconfig / GtkSettings), grim + crispness score → `~/Pictures/fontbench/<ts>/` (`sheet.png` 1:1, `zoom.png` 6×, `report.txt`). Namespace `fontbench` is no-anim in `ext.hypr.shell`.
- `~/.config/matugen/templates/ags-colors.scss` → generates `colors.scss`.

## 12. State & cache files written by the shell

| Path | Owner |
|---|---|
| `~/.local/state/ags/desktop.json` (+ `.bak`) | `desktop.store` |
| `~/.local/share/pomodoro/data.json` | `svc.pomodoro` |
| `~/.local/share/ags/timers.json` | `svc.timer` |
| `~/.local/share/recently-used.xbel` (via `Gtk.RecentManager`; opening a file adds it) | `launcher` files mode |
| `~/.cache/theme_mode`, `theme_idx`, `last_wall` | `cc.theme` (read by `desktop.gallery` for the Goal sample) |
| `~/.cache/ags-files.txt` | `files` |
| `~/.cache/ags-clip/` | `clipboard` |
| `~/.cache/ags-wp/` | `wallpapers` |
| `/tmp/ags-overview/` | `overview.capture` |
| `~/Pictures/Screenshots/`, `~/Videos/Recordings/` | `shot.capture`, `svc.recorder` |

## 13. Reference docs (not code)

- `DESIGN.md` — design system & rules.
- `docs/design_handoff_frosted_shell/` — frosted-glass design handoff (HTML mock + README).
- `docs/design/*.png` — reference screenshots.
- `docs/superpowers/plans/`, `docs/superpowers/specs/` — past implementation plans (overview previews, shell gaps, desktop widgets).
