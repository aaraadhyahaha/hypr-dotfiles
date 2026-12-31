# AGS Shell — Feature Map

A lookup table from **feature → the exact files and symbols that implement it**.
Name a section ID (e.g. `cc.menu`, `desktop.frame.resize`) and only those files need to be opened.

- Anchors are names (functions, constants, CSS selectors, section comments), never line numbers: grep for the name.
- A commit that adds, moves, renames or removes a feature updates its entry here (`CLAUDE.md › Rules`).
- Every feature that has pure logic keeps it in a `*Model.ts` / `model.ts` / `*.ts` next to it, with a `*.test.ts` (`npm test`, Node's test runner). Change the model → run its test.
- Visual rules (tokens, motion, on-state, gotchas) live in `DESIGN.md`. This file only says *where* things are.

**How to use it:** find the section, open the files listed under **Code**, the partial under **Style**, and check **Touches** for anything else the change could ripple into.

---

## 0. Index

| ID | Feature | Main file |
|---|---|---|
| `core.app` | Startup, IPC requests, window list | `app.ts` |
| `core.motion` | `<Motion>`, `ENTER`/`LEAVE` presets, easing; motion token source | `widget/common/motion.ts`, `motionTokens.ts` |
| `core.glass-surface` | Liquid Glass wrapper for any panel or card (regular/full) | `widget/common/GlassSurface.tsx` |
| `core.bloom` | Bloom kit: solid toned popovers/menus (rows, tiles, pills, header, badge, app tones) | `widget/common/bloom.ts`, `bloomModel.ts`, `styles/_bloom.scss` |
| `core.modules` | Module kit: capsules, rounds, segments, rings | `widget/common/modules.tsx`, `styles/_quicksettings.scss` |
| `core.glass-menu` | Glass context menus: one card of the bar's glass around Bloom rows | `widget/common/glassMenu.ts`, `styles/_glassmenu.scss` |
| `core.icons` | Pane Symbols `<Icon>`, live wifi/bt/volume/battery glyphs | `widget/common/Icon.tsx`, `icons.ts` |
| `core.brand` | Tacet: the mark, the name and the main-stage type | `widget/common/mark.ts`, `~/Projects/tacet-font` |
| `core.appicon` | App identity → themed app icon | `widget/common/appIcon.ts`, `appIconModel.ts` |
| `core.filedrag` | Drag a file row into any window | `widget/common/fileDrag.ts` |
| `core.styles` | Tokens, mixins, globals, matugen colors | `styles/_tokens.scss`, `_mixins.scss`, `_tracking.scss` |
| `svc.system` | CPU/RAM/disk/temp polls | `service/system.ts` |
| `svc.recorder` | wf-recorder screen recording | `service/recorder.ts` |
| `svc.pomodoro` | Pomodoro timer engine + history | `service/pomodoro.ts` |
| `svc.motion` | Motion tasks, read-only (session id in keyring) | `service/motion.ts`, `motionModel.ts` |
| `svc.todoist` | Todoist tasks by filter, and completing one (API token in keyring) | `service/todoist.ts`, `todoistModel.ts` |
| `svc.remote` | A web API with a key from the keyring | `service/remote.ts` |
| `svc.timer` | Countdown timers (launcher `timer 10m`) | `service/timer.ts` |
| `svc.desk` | `onDesk`: true on the Desk, the quiet PDF + browser workspace | `service/desk.ts` |
| `svc.focus` | Focus mode (Super+F): hides the bar, dock and desktop widgets | `service/focusMode.ts` |
| `desk.time` | Time left (Continuum or Pomodoro) in the Desk's corner | `widget/desktime/DeskTime.tsx` |
| `svc.sound` | Tacet's five sounds, the low battery notice | `service/sound.ts`, `soundModel.ts`, `lowBattery.ts`, `assets/sounds/` |
| `svc.animations` | One switch for all animations (GNOME `enable-animations`) | `service/animations.ts` |
| `svc.hypr` | Lua-first `hyprctl dispatch` helper | `service/hypr.ts` |
| `svc.caffeine` | Keep awake (hypridle) | `service/caffeine.ts` |
| `svc.power` | Power actions and their second press | `service/power.ts`, `powerModel.ts` |
| `svc.privacy` | Which apps capture mic/camera/screen (AstalWp) | `service/privacy.ts` |
| `svc.state-file` | Read and save small text files (saved state, /proc, /sys) | `service/stateFile.ts` |
| `svc.values` | Clamp, and saved numbers and switches with a default | `service/values.ts` |
| `svc.opened` | An app that was already running comes forward when the user opens it | `service/opened.ts`, `widget/dock/urgentModel.ts` |
| `svc.adopt` | New apps fit in: icon tile trigger, float rules for settings utilities | `service/adopt.ts`, `adoptModel.ts`, `~/.config/hypr/conf/apps.lua` |
| `bar.menubar` | Menu bar: strip, pips, wallpaper shade, right-side titles | `widget/bar/menubar/`, `widget/bar/status/` |
| `bar.menu` | Menu engine: host layer, pointer and key tracking, submenus, panels | `widget/bar/menu/` |
| `bar.appmenus` | Logo, app and Window menus, per-app shortcuts | `widget/bar/menus/` |
| `bar.glass` | Liquid Glass engine (native shader, wallpaper backdrop) | `widget/bar/glass/glass.ts`, `native/glass/` |
| `bar.datemenu` | Clock, notification center, calendar | `bar/modules/DatePanel.tsx` |
| `bar.media` | Player panel | `widget/media/Media.tsx` |
| `bar.privacy` | Mic/camera/screen in use | `bar/modules/Privacy.tsx` |
| `bar.screenshot` | Screenshot session toolbar | `screenshot/Toolbar.tsx` |
| `bar.battery` | Power profiles, charge limit | `bar/modules/battery.ts` |
| `bar.pomodoro` | Pomodoro panel + heatmap | `widget/pomodoropill/*` |
| `bar.tray` | System tray and its apps' menus | `bar/status/tray.ts`, `trayRows.ts`, `TrayIcon.tsx` |
| `cc.*` | Control Center (quick settings) | `widget/bar/quicksettings/*` |
| `notif.row` | One notification row (shared) | `widget/notifications/NotifRow.tsx` |
| `toasts` | Notification popups | `widget/toasts/Toasts.tsx` |
| `osd` | Volume/brightness/mic/caps/kbd OSD | `widget/osd/Osd.tsx` |
| `river.pill` | The dictation service's pill, a stretch of river: level, state, what went wrong | `widget/river/River.tsx`, `meanderModel.ts`, `Water.ts`, `riverModel.ts` |
| `svc.river` | The feed from the dictation service (`~/Projects/river`) | `service/river.ts` |
| `lock.screen` | Tacet's lock screen, a program of its own (`tacet-lock`) | `widget/lock/lock.ts`, `native/lock/` |
| `auth.prompt` | The admin password prompt: the session's polkit agent and its card | `widget/auth/` |
| `lock.sddm` | SDDM's screen after a log out, a copy of the lock screen | `native/lock/sddm/` |
| `closing` | End of the session: waits for open apps, then the desktop closes into the mark | `widget/closing/closing.ts` |
| `boot.quiet` | The mark on black from the boot loader on, no kernel text | `native/boot/` |
| `launcher` | Search: apps, actions, files, sums, emoji, commands | `widget/launcher/Launcher.tsx`, `sources.ts` |
| `files` | The file list in memory, opening and showing files (shown by `launcher`) | `widget/files/fileList.ts`, `fileManager.ts`, `staleTrash.ts` |
| `clipboard` | Clipboard history (shown by `launcher`) | `widget/clipboard/clips.ts` |
| `wallpapers` | Wallpaper picker | `widget/wallpapers/Wallpapers.tsx` |
| `shot.*` | Screenshot session (overlay + toolbar), capture, preview toast | `widget/screenshot/Screenshot.tsx`, `ShotMenu.tsx` |
| `desktop.*` | Desktop widgets, grid, edit mode, gallery | `widget/desktop/*` |
| `dock.lab` | Isolated nested-Hyprland test lab for the dock | `scripts/dock-lab/` |
| `dock.models` | Pure dock logic: items, layout, motion, visibility, behaviour | `widget/dock/*Model.ts`, `types.ts` |
| `dock.store` | Dock config store (`dock.json`) and `ags request dock` | `widget/dock/store.ts`, `debug.ts` |
| `dock.service` | Dock windows, apps and actions → item list | `widget/dock/service.ts` |
| `dock.badges` | Badges and progress on dock icons (app-reported and unseen notifications) | `widget/dock/badges.ts`, `badgeModel.ts`, `DockStrip.ts`, `controller.ts` |
| `dock.audio` | Speaker disc on apps that make sound, click or menu to mute | `widget/dock/audio.ts`, `audioModel.ts`, `DockStrip.ts`, `controller.ts`, `Menu.tsx` |
| `dock.visibility` | Dock hide modes (always/dodge/autohide), edge trigger, shell insets | `widget/dock/visibility.ts`, `overlapModel.ts` |
| `dock.drop` | Drops from outside: files on an app, apps and .desktop files to pin, folders for stacks; launcher app rows as drag sources | `widget/dock/dropModel.ts`, `dragRead.ts`, `controller.ts`, `drag.ts`, `widget/common/fileDrag.ts` |
| `dock.minimize` | Minimize into the dock, restore, hide an app | `widget/dock/minimize.ts`, `minimizeModel.ts`, `service.ts` |
| `dock.effect` | Genie and scale effects of minimize and restore | `widget/dock/Effect.ts`, `genieModel.ts`, `native/dockfx/` |
| `dock.menu` | Dock right-click menu and scroll cycling | `widget/dock/Menu.tsx` |
| `dock.keyboard` | Keyboard control of the dock (Super+Shift+D): arrows, type-to-jump, Enter, context menu; `dock activate <n>` | `widget/dock/keyboard.ts`, `keyboardModel.ts`, `controller.ts` |
| `dock.spaces` | "Assign to Workspace" and "Open at Login" in the dock menu | `widget/dock/assignModel.ts`, `service.ts`, `Menu.tsx`, `~/.config/hypr/conf/dock.lua` |
| `dock.stacks` | Folder stacks: click a folder in the dock for its files (grid or list), drag them out | `widget/dock/Stack.tsx`, `stackModel.ts`, `Menu.tsx` |
| `dock.dropfx` | Feedback of a file dragged over the dock: swell, label, Trash lid, falling file | `widget/dock/dropFx.ts`, `dropFxModel.ts` |
| `dock.trash` | Trash in the dock: full/empty icon, drop files to trash, empty with a confirmation | `widget/dock/trash.ts`, `trashModel.ts`, `Menu.tsx` |
| `dock.previews` | Window previews and media controls when hovering a dock icon | `widget/dock/Previews.tsx`, `previewModel.ts` |
| `dock.settings` | Dock settings popover (separator or empty-dock right-click) | `widget/dock/Settings.tsx`, `settingsModel.ts` |
| `dock.drag` | Dock drag to reorder, remove (unpin) and resize | `widget/dock/drag.ts`, `reorderModel.ts`, `controller.ts` |
| `dock.surface` | Dock layer windows (bottom/left/right, one per monitor) and static renderer | `widget/dock/Dock.tsx`, `controller.ts`, `DockStrip.ts`, `frame.ts`, `textures.ts`, `styles/_dock.scss` |
| `settings` | Settings app (Super+comma): sidebar, live search, twelve pages | `widget/settings/Settings.tsx`, `pages/*.ts` |
| `svc.prefs` | Preferences saved by Settings, also read by Hyprland | `service/prefs.ts`, `~/.config/hypr/conf/prefs.lua` |
| `ext.hypr.shell` | AGS IPC keybinds + layer rules (blur, no-anim) | `~/.config/hypr/conf/shell.lua` |
| `ext.hypr.binds` | Window, workspace, scratchpad, media binds | `~/.config/hypr/conf/binds.lua`, `conf/float_place.lua`, `conf/float_memory.lua`, `conf/float_top.lua` |
| `ext.hypr.desk` | The Desk (Super+D): PDF beside one browser window; PDF picker (Super+O) | `~/.config/hypr/conf/desk.lua`, `conf/desk_recent.lua` |
| `ext.hypr.look` | Gaps, decoration, blur, layouts, animations | `~/.config/hypr/conf/look.lua`, `animations.lua`, `float_blur.lua` |
| `ext.hypr.session` | Monitors, env, autostart, input, window rules, idle/lock | `~/.config/hypr/conf/*.lua`, `hypridle.conf` |
| `ext.hypr.scripts` | Wallpaper + theme scripts, fontbench | `~/.config/hypr/scripts/*.sh`, `scripts/fontbench/` |

---

## 1. Core

### `core.app` — startup & IPC
- **Code:** `app.ts`. `requestHandler` maps `ags request <cmd>` → toggle functions; `main()` moves to `$HOME` (launched apps inherit the folder), calls `restoreTimers()` (`svc.timer`) and creates every window once (Desktop, one Bar per monitor, Toasts, Launcher, OSD, Wallpapers, Screenshot, ShotPreview, ShotMenu, Dock). Hyprland starts and restarts it through `~/.config/hypr/scripts/ags-run.sh`.
- **IPC commands:** `toggle-launcher [prefill]`, `toggle-files` and `toggle-clipboard` (the launcher in that mode), `launcher-bench [query…]` (`launcher`; lab only), `osd-brightness`, `toggle-wallpapers`, `screenshot`, `screenshot-full`, `toggle-shotmenu`, `toggle-datemenu`, `toggle-cc`, `toggle-power`, `toggle-widgets`, `toggle-focus`, `toggle-settings`, `settings-bench [warm runs]` (`settings`; lab only), `auth` (`auth.prompt`; lab only), `glass-surface demo on|off | hide | show | stats` (`core.glass-surface`).
- **Pattern for a new IPC command:** export `toggleX` from the widget (module-level `let toggleFn`), add one `if` in `app.ts`, bind it in `ext.hypr.shell`.
- **Also:** `style.scss` (only `@use` lines — add new partials here), `env.d.ts` (module typings), `tsconfig.json`, `package.json` (`npm test`).
- **Driving the live shell (what works for testing, Hyprland's Lua config):**
  - **Open/close:** `ags request <cmd>`; **stacking:** `hyprctl layers -j` lists each level bottom → top, after `order` sorting.
  - **Keys:** `wtype -k Escape` (any keysym) reaches the focused surface, so focus and key handling can be checked.
  - **Pointer:** `hyprctl dispatch 'hl.dsp.cursor.move({x=640,y=670})'` (logical px; the old `dispatch movecursor X Y` is a Lua syntax error) moves it, but a warp sends GTK no motion/enter events, so it can't show which layer takes the pointer.
  - **Clicks:** none. `ydotool` needs `ydotoold`, which needs `/dev/uinput` (`root:input`); this user isn't in `input`, so the service dies (`start-limit-hit`). Pointer input (clicks, drags, hover) is a manual check.

### `core.motion` — animation system
- **Code:** `widget/common/motion.ts`
  - `MOTION` durations · `LAYER_GONE` (wait out a layer window's slide-out before capturing) · `EASE` (built by `bezier`; y unclamped, so overshoot works) · `Pose` (incl. `rot`, degrees) / `Anim` types.
  - `Motion` GObject class (paint-time transform) · `ENTER` / `LEAVE` presets · `settle` / `LIFT` · `onShow()`.
  - Whole-layer slides (sheets from the top, OSD and screenshot toolbar from the bottom) are Hyprland's: layer rules `ags-sheets` / `ags-risers` in `~/.config/hypr/conf/shell.lua`; windows and workspaces in `conf/animations.lua`.
- **Tokens:** `widget/common/motionTokens.ts` is the single source (`DURATIONS`, `COMPOSITOR`, `CURVES`). `npm run motion` (`scripts/motion.ts` → `motionTokensModel.ts`, tested by `motionTokensModel.test.ts`) generates SCSS `$dur*`/`$ease*` in `styles/_motion.scss` (forwarded by `_tokens.scss`) and `~/.config/hypr/conf/motion.lua`. Rules: `DESIGN.md › Motion`.
- **Touches:** every popover and layer window.

### `core.modules` — the module kit of the bar's panels
- **Code:** `widget/common/modules.tsx` — `FlatModules` (modules on the menu bar's card), `cells(n)` (px across n cells), `Action`, `Ring`, `onClass` (toggles a class without rebinding `class`, which would wipe the ink classes). `CELL`/`GAP`: `cc.ts`.
- **Style:** `styles/_quicksettings.scss` (`.cc-mod`, `.cc-card`, `.cc-capsule`, `.cc-fill`, `.cc-disc`, `.cc-big`, `.cc-play`, `.cc-gauge`, `.cc-alert`, the `cc-ink` mixin).
- **Used by:** `bar.datemenu`, `bar.media`, `bar.pomodoro`, `svc.power`, `bar.privacy`.

### `core.glass-menu` — context menus on glass
- **Code:** `widget/common/glassMenu.ts` — `glassMenu({ width, from, position, wrap })` → `{ pop, panel, fill, choose, follow }`: one `GlassSurface` shape (`menu-card`, `MENU_RADIUS`) holding Bloom rows; always regular glass and `MENU_WIDTH` wide unless told otherwise, `wrap` puts something around the card. One per place, refilled with `fill` on every open: each owns a GL context. `menuSep`. Without glass: a solid Bloom panel. **Selection:** `widget/common/menuSelection.ts` — `menuSelection(pop, panel)`: class `selected` on one `bloom-row`, moved by pointer and keys; `choose(act)` blinks the row, closes, acts (every row that closes its menu goes through it); `follow` after a scroll. Rows are `glass-solid` (`ownHighlight`), so the shader draws no droplet for them.
- **Style:** `styles/_glassmenu.scss` (`.bloom.menu-card`, the `menu-rows` mixin (the selected row), the `menu-ink` mixin on top of `pnl-glass` from `_panels.scss`).
- **Used by:** `bar.tray`, `dock.menu` (and `dock.settings`), the desktop and widget menus and the "Edit Widget…" form (`widget/desktop/menu.ts`).

### `core.icons`
- **Fonts:** Pane Symbols (solid, also used for `.fill`) / Glyphs, built by `~/Projects/pane-icons/symbols.py` (Material Symbols names; installed by its `build.py`); tokens `$font-symbols`, `$font-symbols-fill`, `$font-icon`. **Add a new icon name there first.**
- **Code:** `widget/common/Icon.tsx` (ligature label, `fill` variant) · `widget/common/icons.ts` (`wifiIcon`, `btIcon`, `volumeIcon`, `batteryIcon`).
- **Used by:** bar pill (`cc.pill`), battery, OSD, CC panels.

### `core.brand` — Tacet's mark, name and main-stage type
- **Code:** `widget/common/mark.ts` (`MARK`, `NAME`), used by `bar.appmenus` and the About page (`head` in `pages/about.ts`).
- **Style:** `$font-mark`, `$font-stage`, `$font-stage-hero` (`_tokens.scss`), `@include stage($size)` (`_mixins.scss`): `.cc-big`, `.dw-big`, `.set-title`, the name in `.set-brand`. The menu bar never uses it.
- **Fonts:** `~/Projects/tacet-font/build.py` installs Tacet Serif, Tacet Serif Display (Newsreader at two optical sizes) and Tacet Mark. Without them the stage falls back to SF Pro and the mark is an empty box.

### `core.appicon` — whose app is this (themed Pane icon)
- **Code:** `widget/common/appIcon.ts` — `appIcon(...hints): Gio.Icon | null`: the matching desktop entry's icon, else a theme icon named like a hint, else null (caller shows its fallback); `appName(...hints)`: its display name; `tileIcon`/`tileName`: the tile of an app whose entry names an image file (dock and launcher use them too). Names are tidied by `cleanName(name, id)` (versions, packaging words, generic tails; exceptions in `NAMES`), which launcher rows (`readApps`), dock labels (`identify`, the installed map in `dock/service.ts`) and the menu bar (through those) use too; search matches the original name. Anything that shows an app's identity goes through it. **Model:** `appIconModel.ts` (`matchApp`: id, WM class, name, program; `cleanName`). **Test:** `appIconModel.test.ts`.
- **Used by:** `notif.row`/`toasts`, `bar.privacy` rows, `bar.media` cover fallback. Launcher quick actions name app icons directly. Theme: Pane Voice, `~/Projects/pane-icons/voice.py` (set by `theme-apply.sh`); `bar.tray` uses `paneAppIcon` (Pane tiles only). File-type icons come from the theme itself.

### `core.glass-surface`: Liquid Glass beyond the bar
- **Code:** `widget/common/GlassSurface.tsx` (`<GlassSurface mode="regular"|"full">`, `glassSurfaceRequest`: `ags request glass-surface demo on|off | hide | show | stats`). The engine is `BarGlass` in `widget/bar/glass/glass.ts` (`wanted`, `judgeRegular`, `setMode`, `reset`, `layerOrigin`, `wallHint`). The guarded import is `widget/bar/glass/lib.ts`. Pure logic: `glassModel.ts` (`itemHighlight`, `surfaceHighlightRect`, `nestedRadius`, `regularGlass`). Config: `GLASS.surface`. Shader param `refract` (0 = regular). Styles: `styles/_glasssurface.scss`.
- **Rollout:** `native/glass/HANDOFF.md` › Glass rollout (one element per step).
- **Used by:** `wallpapers`, `osd`, `toasts`, `shot.preview`. Popovers are not glass (they are `core.bloom`), except `core.glass-menu`'s, which use `widget/common/glassPopover.ts` (`enterWhenInked`, `warmGlass`, `FLOOR`/`LARGE_FLOOR`, `MODULE_PARAMS`).
- **Multi-shape surfaces:** `shapes` (class → radius; each match is its own `.glass-shape` pill with its own ink and per-shape hover/open/selected highlights; max 8), `rim` (keep the preset's specular), `params` (shader overrides, e.g. `merge: 0`); `findShapes` in `GlassSurface.tsx`, `BarGlass.track(name, widget, radius)`, pure `capShapes` in `glassModel.ts`. `.glass-keep`: a selected row keeps its own highlight. **In a popover:** `BarGlass.origin`/`placed`/`watch`, `surfaceOrigin` in `glass.ts`; an Accessor `mode` preloads the wallpaper; `BarGlass.unscaled` draws nothing until a full-mode popup has the parent's fractional scale. `tintSpec` (`TintSpec`): per-surface overrides of `GLASS.tint`. Wallpaper prep: `backdrop.ts` `prepare` is queued and cached, so many areas share one file.

### `core.bloom`: Bloom menus and popovers
- **Code:** `widget/common/bloom.ts` — `bloomEnter` (TSX popover: class `bloom-pop`, 6px `BLEED`, `ENTER.bloom` or `ENTER.bloomLarge` for a `large` panel), `bloomFrame` (the same frame with no entrance, for glass popovers), `bloomPopover` (imperative), factories `bloomRow`, `bloomSwitchRow`, `bloomPills`, `bloomHead`, `bloomBadge`, `bloomThumb`, `icon`; `setTone`; app tones `toneOfIcon`/`toneOfFile` (cached, sampled at 24px). Accessor props are followed while mapped (`follow`).
- **Used by:** `core.glass-menu` and everything on it (rows, pills, switches, header), `core.modules` (frame, fallback), `cc.*`, `dock.previews`.
- **Pure:** `bloomModel.ts` — `TONES`, `toneFromPixels` (saturated pixels vote for the nearest tone hue; little colour → slate), `nearestTone`, `hsv`. Test: `bloomModel.test.ts`.
- **Style:** `styles/_bloom.scss` (`.bloom`, `.tone-*` → `--tone`/`--tone-press`/`--tone-tint`/`--tone-wash`/`--tone-ink`, `button.bloom-row|bloom-pill|bloom-round|bloom-cta`, `.bloom-switch`, `.bloom-head`, `.bloom-card`, `.bloom-bare` (corner inset for text/icons with no fill; a label placed straight in the panel gets it unasked), `.bloom-thumb`, `scale.bloom-slider`); tones `$bloom-*` in `_tokens.scss`. Motion: `CURVES.pop`/`EASE.pop`, `ENTER.bloom`/`bloomLarge`, origins `top-right`/`left`/`right`. Rules: `DESIGN.md › Bloom menus and popovers`.

### `core.surface`
- **Code:** `widget/common/surface.ts` — `surfaceTop()`: top margin (16% of monitor height) of the launcher.

### `core.filedrag` — drag a file row into any window
- **Code:** `widget/common/fileDrag.ts` — `attachDrag(row, what, { begin, end(dropped) })` (`what()` is read when the drag starts: a file, or a launcher app for `dock.drop`) and `attachFileDrag(row, path, …)`: `Gtk.DragSource`, COPY only (a drop never moves the file); content is `text/uri-list` (`uriList` in `filesModel.ts`) + `text/plain;charset=utf-8` path; drag icon is a static 48px themed-icon paintable (`fileIcon`), so the compositor moves it and AGS does no per-frame work. `drag-cancel` → `end(false)`.
- **Callers' contract:** rows activate on `released` (a drag claims the press); `begin` hides the card (`close()`; hiding the source window mid-drag is fine); `end(true)` leaves it closed; `end(false)` re-shows it without `open()`'s reset; hover doesn't change the selection while dragging.
- **Used by:** `launcher` (file and app rows), `dock.stacks`.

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
- **Used by:** `bar.menubar` (CPU and memory readings), `desktop.w.system`.

### `svc.recorder` — screen recording
- **Code:** `service/recorder.ts` — `recording`/`elapsed` state, `fps` (next recording's constant rate, 0 = wf-recorder's variable default → `-r`) / `recFps` (running one's), `startRecording({geometry, audio})`, `stopRecording` (SIGINT), `toggleRecording`, `fmtElapsed`. Output: `~/Videos/Recordings/rec_<stamp>.mp4`.
- **Used by:** `bar.menubar`, `cc.menu` (Record), `bar.screenshot` toolbar (video mode).

### `svc.pomodoro` — timer engine
- **Code:** `service/pomodoro.ts` — singleton `pomodoro`.
  - Types (`Phase`, `Settings`, `PomodoroState`) · persistence `load`, `saveText` (`~/.local/share/pomodoro/data.json`)
  - `class Pomodoro`: getters `settings`/`days`/`today`/`streak`/`fraction`
  - controls `toggle`/`start`/`pause`/`reset`/`skip`/`setTask` · `startFocus(mins?, task?)` (one-off focus length, used by the launcher) · `setSettings`
  - `persist`/`restore` (survives restarts via wall-clock end)
  - `tick` · `advance` (phase change, day stats, notify-send + `svc.sound`)
- **Used by:** `bar.pomodoro`, `launcher` (`pomo`/`focus` actions).

### `svc.motion` — Motion tasks (read-only, GET only)
- **Code:** `service/motion.ts` — `motionTasks`, `motionProblem` (`no-token`/`auth`/`offline`/`error`) state. `refreshMotion()` (`svc.remote`): `GET /api/agenda?days=14` on the deployed worker with the owner's `__Host-sid` cookie from the keyring (`service motion`); `useMotion(live)` starts a 5-min refresh that skips while the desktop is hidden and catches up when it shows; `openMotion(path)` → `xdg-open`.
- **Sign in:** `scripts/motion-login.sh` posts the password to `/oauth/login` and stores only the session id. Using it keeps it alive (30 d sliding).
- **Model:** `service/motionModel.ts` — `parseAgenda`, `byFilter` (overdue/today/upcoming against the local day), `dayLabel`, `dueLabel`, `FILTERS`, `AGENDA_DAYS`. **Test:** `motionModel.test.ts`.
- **API source:** `~/Projects/motion/worker/src/{services/agenda.ts,api/views.ts,auth/session.ts}`.
- **Used by:** `desktop.w.motion`.

### `svc.timer` — countdown timers
- **Code:** `service/timer.ts` — `timers` state; wall-clock ends persisted to `~/.local/share/ags/timers.json` (`load`, `saveText`), so they survive restarts and suspend; `ring` (notify-send + `svc.sound`, "late" if it ended while ags was down); `addTimer(secs, label)`; `cancelTimer(id)`; `restoreTimers()` (called in `app.ts`).
- **Model:** `service/timerModel.ts` — `Timer` type, `fmtSpan`, `fmtLeft`, `fmtClock`, `splitDue`, `sanitize`, `timerTitle`. **Test:** `timerModel.test.ts`.
- **Used by:** `launcher` (`timer 10m tea` starts one; bare `timer` lists running ones, Enter cancels).

### `svc.desk` — is the Desk on screen
- **Code:** `service/desk.ts` — `onDesk` state, from the focused workspace's name (`ext.hypr.desk`).
- **Used by:** `bar.menubar` (the bar drops below the windows, keeping its exclusive zone), its pips (the Desk gets none), `dock.visibility` (`blocked`), `toasts` (`held` until you leave, newest `HELD_MAX` then shown; critical ones and `TIMERS` pass).

### `svc.focus` — focus mode: only the windows stay
- **Code:** `service/focusMode.ts` — `focusMode` state, `setFocusMode`, `toggleFocusMode`; exiting clamps floating windows back inside each monitor's usable area (`reserved + gaps_out`) and records their focus-mode geometry in `$XDG_RUNTIME_DIR/ags-focus-floats.json`, and re-entering restores them when still at the clamped spot via pure `service/focusModeModel.ts` (`parseGapsOut`, `monitorBounds`, `monitorUsableArea`, `hasReserved`, `clampFloat`, `floatsToClamp`, `floatsToClampPlan`, `parseSavedFloats`, `planRestore`; test: `focusModeModel.test.ts`). IPC `toggle-focus`, Super+F (`ext.hypr.shell`). Every workspace and monitor; focus mode itself is not saved.
- **Used by:** `bar.menubar` (the bar unmaps with its exclusive zone, so windows grow into the space), `dock.visibility` (`focus` in `hideModel.ts`: hides every mode, "always" too), `widget/desktop/Desktop.tsx` (unmapped), `widget/desktop/state.ts` (edit mode and focus mode end each other; `live` pauses), `desk.time` (hidden), `toasts` (held like on the Desk).
- `toggle-cc` and `toggle-datemenu` end it: their panels hang from the bar.

### `desk.time` — time left on the Desk
- **Code:** `widget/desktime/DeskTime.tsx` (click-through layer window, checked every `CHECK_S` only on the Desk), `service/deskTimeModel.ts` `deskTime` (whole minutes; both running → the one ending first), `styles/_desktime.scss`.
- Reads `$XDG_RUNTIME_DIR/continuum/state.json` and `svc.pomodoro`.

### `svc.hypr` — dispatch helper
- **Code:** `service/hypr.ts` — `hyprDispatch(lua, legacy)`: Lua `hl.dsp.*` first, legacy `hyprctl dispatch` fallback (AstalHyprland's own dispatch is broken on Hyprland ≥ 0.55).
- **Used by:** `bar.menubar` (`workspaces.ts`), `widget/dock/service.ts`, `settings`, `svc.focus`.

### `svc.caffeine` — keep awake
- **Code:** `service/caffeine.ts` — `awake`, `caffeineOn()` (`pgrep hypridle`, updates the state), `setCaffeine(on)` (sets the state at once, restarts hypridle without its timers: `hypr/hypridle-awake.conf`, `hypridle-run.sh --awake`), `reloadIdle()`, `watchCaffeine()` (re-checks every 30s, starts a hypridle that is gone). hypridle is never left stopped: it also locks for "Lock Screen" and before sleep. **Model:** `idleState` in `idleModel.ts`. **Used by:** `cc.menu`, `cc.shell` (the pill's cup), `launcher`.

### `svc.prefs` — preferences with no widget of their own
- **Code:** `service/prefs.ts` (`prefs`, `updatePrefs`: `~/.local/state/ags/settings.json`), pure `prefsModel.ts` (`Prefs`, `DEFAULTS`, `normalize`; test: `prefsModel.test.ts`). `~/.config/hypr/conf/prefs.lua` reads the same file for `input.lua` and `monitors.lua` (the latter is skip-worktree: this machine's copy isn't in git).
- **Applied by:** `service/hyprPrefs.ts` (`setScale`, `setInput`: live through `hyprctl eval`), `cc.ts` `setNightK` (Night Light), `Toasts.tsx` (toast time), `service/idle.ts` `setIdle` (dim, lock, sleep: writes `~/.local/state/ags/hypridle.conf` from pure `idleModel.ts` `idleConfig` and calls `reloadIdle` of `svc.caffeine`; test: `idleModel.test.ts`).
- **Starting hypridle:** always `~/.config/hypr/scripts/hypridle-run.sh`: the generated file when there is one, else `hypr/hypridle.conf`. Once a timer was set in Settings, edits to `hypridle.conf` do nothing: change `idleModel.ts`, or delete the generated file.

### `lock.screen` — Tacet's lock screen
- **Started by:** Super+L directly (`hypr/conf/binds.lua`); the power menu, idle and sleep through `loginctl lock-session` and hypridle's `lock_cmd` (`hypr/hypridle.conf`, `hypridle-awake.conf` and `service/idleModel.ts`, keep them the same); at login by `hypr/conf/autostart.lua`. hyprlock where it isn't installed.
- **Code:** `widget/lock/lock.ts`: `Scene` (wallpaper and clock, drawn; `widget/common/wall.ts` has the wallpaper and the mark, shared with `closing`), `view` (one window per monitor), `check` (password), `flight`/`match`/`leave` (the unlock), `giveUp`. Outside the shell: a crash of either doesn't touch the other. It exits 0 only after the right password.
- **Model:** `lockModel.ts` (`clockPose`, `verdict`). **Test:** `lockModel.test.ts`. Timings: `LOCK` in `motionTokens.ts`.
- **Install:** `native/lock/rebuild.sh`, after every change here → `~/.local/bin/tacet-lock`, `~/.local/lib/tacet/` (its two sounds too). `auth.c` (`tacet-auth`) asks PAM, with the service `tacet-lock` (it opens the keyring too), or hyprlock's where that isn't installed. `tacet-lock` starts hyprlock when Tacet's ends any other way than unlocked. `--preview`: the same on a layer, nothing is locked. `--startup`: begins with the mark on black (`startup`, `openingBox`). `TACET_TRACE=1` prints the ms between frames.
- **Login:** `native/lock/login/install.sh` (root; `--remove` undoes it) writes `/etc/sddm.conf.d/10-tacet-login.conf` (SDDM opens the session without asking, once per boot) and `/etc/pam.d/tacet-lock`. `hypr/conf/autostart.lua` runs `tacet-lock --login` first: `--startup` unless SDDM's own screen asked (after a logout; logind's `Service`). The shell starts behind the lock, so nothing in it may ask the keyring before it is open (`loginKeyring` in `service/motion.ts`).
- **Unlock:** the clock flies on the layer `tacet-unlock` (made before locking: layer-shell refuses surfaces while locked), after the session is open; clicks go through it. The bar's clock steps aside: `ags request menubar clock hide|show` (`hideClock` in `bar/modules/Clock.tsx`).
- **Testing:** only in `dock.lab`, with `rebuild.sh --test DIR` and password rules in `DIR/pam.d`: three wrong passwords against the real rules lock the account. Put a stub `hyprlock` first in the PATH: the fallback asks the real rules.

### `auth.prompt` — admin password prompt
- **Code:** `widget/auth/agent.ts` (`startAgent`: the polkit agent over D-Bus, a queue with one question on screen, `tryPassword` through polkit's own helper), `prompt.ts` (`showPrompt`: the card `auth` and a veil `auth-veil` per monitor, made for each question; `startAuth`, called last in `app.ts`; `authDemo`). **Model:** `authModel.ts` (`wording`, `askerOf`, `plain`). **Test:** `authModel.test.ts`. **Style:** `styles/_auth.scss`.
- **Rules:** only polkit may ask. The helper starts on Allow, so cancelling never counts as a failed login. A command run as another user is always shown whole; polkit shortens it in its sentence, so then it is read from pkexec's own command line. Text a program chose goes through `plain`.
- **Motion:** Hyprland's (`ags-sheets`, `ags-auth` in `hypr/conf/shell.lua`).
- **Fallback:** KDE's agent (`KDE` in `prompt.ts`), started when registering fails. If another agent is registered already, that one stays.
- **Testing:** `ags request auth [sentence] [command]` in `dock.lab` only ("yes" is the password). Never try wrong passwords for real: three lock the account.

### `lock.sddm` — SDDM's screen after a log out
- **Code:** `native/lock/sddm/Main.qml`, an SDDM theme. It repeats `lock.screen`'s look and startup scene in QML (the numbers of `CSS` and `arrange` in `lock.ts`, `lockModel.ts`, `LOCK`): change them together. F2 picks the next session.
- **Install:** `native/lock/sddm/install.sh` (root; `--remove` undoes it), after every change here → `/usr/share/sddm/themes/tacet` (with the fonts, copied from the home folder: they aren't in the repository), `/etc/sddm.conf.d/20-tacet-theme.conf`, `/var/lib/tacet`.
- **Wallpaper:** `wallpaper.sh` writes `/var/lib/tacet/wall.jpg`, already darkened (`shadeAlpha`); `hypr/scripts/wallpaper-set.sh` runs it on every change.
- **Testing:** `DESTDIR=DIR install.sh`, then `sddm-greeter-qt6 --test-mode --theme DIR/usr/share/sddm/themes/tacet`; its errors only show with `QT_FORCE_STDERR_LOGGING=1`.

### `closing` — shutdown, restart and log out
- **Started by:** `runPower` (`svc.power`) for logout, reboot and shutdown. The power button itself is logind's and skips it.
- **Code:** `widget/closing/closing.ts`: `endSession` (asks every window to close, waits for the dock's `windows` to be empty; a second pick while waiting changes `op`), `showCard` (after `CLOSING.ask`: the apps still open, Show, Cancel, "Anyway"; no keyboard, no veil), `finish` (one `ClosingScene` per monitor, then `POWER[op].cmd`), `holdOn` (ignores SIGTERM so the mark outlives the desktop; the shell ends with Hyprland). Still here `STUCK` ms after the command, or it failed: the desktop comes back with a notification.
- **Rules:** an app that stays open is never forced; "Anyway" leaves its windows to systemd's SIGTERM.
- **Model:** `closingModel.ts` (`closingAt`: the scene's frame at a time; `wording`, `appsOf`). **Test:** `closingModel.test.ts`. Timings: `CLOSING` in `motionTokens.ts`, on `LOCK.opening`'s curve. **Style:** `styles/_closing.scss` on top of `_auth.scss`. **Layer rules:** `ags-closing-top`, `ags-no-anim`, `ags-sheets`, `ags-auth` in `hypr/conf/shell.lua` (`closing`, `closing-card`).
- **Testing:** `ags request closing shutdown|reboot|logout` in `dock.lab` only (`closingDemo`): systemctl is a stub there, logout ends the lab.

### `boot.quiet` — the mark on black while booting
- **Install:** `native/boot/install.sh` (root; `--remove` undoes it) changes the `linux` boot image only; `linux-lts` keeps Arch's logo and all the text, as the way back (hold Space at power-on). It builds a test image first and restores the preset if the real build fails. Run it again after changing `/etc/kernel/cmdline`.
- **Code:** `splash.py` draws the mark as a BMP where `MARK` in `lockModel.ts` puts it, and `tacet-lock --startup` begins with it already there: one scene. It is gone for a moment while Hyprland starts (accepted by the user); `mkinitcpio.conf` is `/etc/mkinitcpio.conf` with systemd hooks: the udev ones print the disk check's result, and the first text on the console takes the mark off the screen.

### `svc.power` — power actions
- **Code:** `service/power.ts` — `runPower(op)`: Lock and Sleep at once, the rest through `endSession` (`closing`). **Model:** `powerModel.ts` (`POWER`: icon, text, key, sub, cmd, `risky`; `pressPower`: a risky one needs a second press between `ARM_GUARD` and `ARM_HOLD`; `opForKey`). **Test:** `powerModel.test.ts`. **Used by:** `cc.power`, `launcher`.

### `svc.privacy` — apps capturing mic / camera / screen
- **Code:** `service/privacy.ts` — `privacy` state; `update(gone?)` rebuilds it from `audio.recorders` + `video.recorders` (minus a node being removed) and only sets it when the value changed. Signal-driven, no polling: recorder/source/mic added/removed, per-node `notify::` via `watch`/`unwatch` (recorders `RECORDER`, mics `mute`/`is-default`), `default-microphone`. `targetOf` resolves a stream's target from `targetSerial` or the `target.object` prop (serial or node.name). `audioStream`: a speaker target or `stream.capture.sink` marks desktop-audio `monitor`; otherwise the target mic (else the `isDefault` entry of `microphones`) gives `muted`. `videoStream`: target in `video.sources`, else `guessSource`. The shell's own streams drop out by `ownPid`. `toggleMicMute()`.
- **AstalWp gotchas (0.1):** `Node.state` never leaves CREATING, so running/paused can't be told; `targetSerial` reads 0 when unset and ignores `target.object`; `defaultMicrophone` is a separate object from its `microphones` entry and can lag on `mute`.
- **Model:** `service/privacyModel.ts` — `Source`/`Stream`/`Privacy` types, `IGNORE` (cava, pavucontrol, easyeffects, wf-recorder), `isCamera` (v4l2/libcamera/role Camera), `guessSource` (the camera, only if every video source is one), `classify` (skips own pid and monitor capture; non-camera video → screen), `summarize` (per-app dedupe, `level` screen > camera > mic, `micMuted` = every mic stream muted), `samePrivacy`. **Test:** `privacyModel.test.ts`.
- **Used by:** `bar.privacy`.

### `svc.todoist` — Todoist tasks by filter
- **Code:** `service/todoist.ts` — `watchFilter(query, live, show)` (one `Feed` per filter: `groups` + `problem` `locked`/`no-token`/`auth`/`query`/`offline`/`error`; read every 2 min while `live` and when the desktop shows again), `savedFilters`/`refreshFilters()`, `openTodoist(id?)` (`todoist://` link). API v1: `GET /tasks/filter`, `POST /sync` for the saved filters only.
- **Completing:** `tick(id)` and `ticks` (`waiting`/`sending`/`failed`): Todoist is told `UNDO_MS` after the tick, ticking again before that takes it back; then `POST /tasks/{id}/close`, the only write.
- **Sign in:** `scripts/todoist-login.sh` checks the API token and stores it (`service todoist`).
- **Model:** `service/todoistModel.ts` — `splitQuery` (the API takes no commas: one request and one group per part), `parsePage`, `plainTitle`, `byDue`, `isLate`, `dueText`, `without`, `parseFilters`. **Test:** `todoistModel.test.ts`.
- **Used by:** `desktop.w.todoist`.

### `svc.remote` — a web API with a key from the keyring
- **Code:** `service/remote.ts` — `secret(service, locked?)` (waits while reading the key would ask for a password: `wouldAsk`; `locked` is called when it has to), `fetchText(url, headers, form?)` (Soup 3), `HttpError`.
- **Used by:** `svc.motion`, `svc.todoist`.

### `svc.state-file` — saved state and small reads
- **Code:** `service/stateFile.ts` — `readText` (null when unreadable), `saveText(path, text, owner)` (atomic, creates the folder, logs failures), `backUp` (→ `.bak`), `debounced(write)` (300ms).
- **Used by:** `svc.system`, `svc.pomodoro`, `svc.timer`, `desktop.store`, `dock.store`, `widget/dock/service.ts` (session), `widget/dock/minimize.ts`, `readSys` in `cc.ts`, `readFileOr` in `theme.ts`, `osd`, `dock.audio`, `auth.prompt`.

### `svc.values` — number and saved-value checks
- **Code:** `service/values.ts` — `clamp(v, lo, hi)` (`lo` wins when the range is empty), `clamp01`, `num`/`bool` (a saved value, or its default). Pure. **Test:** `values.test.ts`.
- **Used by:** most `*Model.ts` files, sliders and scrollers. `widget/screenshot/model.ts` keeps its own `clamp`: there `hi` wins.

### `svc.opened` — a running app comes forward when the user opens it
- **Code:** `service/opened.ts` (`opened`, `sinceOpened`, `answered`). `opened()` is called by the launcher's app rows (`sources.ts`), `openPath` (`fileList.ts`), the dock's `launch` and `launchAction`, and a notification's buttons (`NotifRow.tsx`). `widget/dock/service.ts` then focuses the first window that asks (`urgent`) within `ANSWER_WITHIN` (`answersOpening` in `urgentModel.ts`, test beside it); any other request only marks it urgent, since Hyprland's `focus_on_activate` is off.

### `svc.adopt` — newly installed apps fit in
- **Code:** `service/adopt.ts`: `startAdopt` (from `app.ts` `main`; once at idle, then on `Gio.AppInfoMonitor` "changed" after `SETTLE_MS`), `adopt` (one run at a time: `~/Projects/pane-icons/adopt.py` when it exists, then `writeRules`). **Model:** `adoptModel.ts` (`floatsByDefault`, `windowClass`, `namedClasses`: classes `rules.lua`/`shell.lua` already name, `floatData`). **Test:** `adoptModel.test.ts`.
- **Script contract:** prints one JSON line per newly adopted icon (`{"id", "icon"}`) or nothing, exit 0; a failure is logged once. An `Icon=` that is a file path can't be themed: its tile is named after the desktop id, and `tileIcon`/`tileName` (`core.appicon`) use it.
- **Hyprland:** writes `~/.local/state/ags/apps.lua-data` (one window class per line); `~/.config/hypr/conf/apps.lua` floats and centres them, read when the config loads. Test: `lua conf/apps.test.lua` from `~/.config/hypr`.

### `svc.sound` — Tacet's own sounds
- **Code:** `service/sound.ts` (`playSound`: through `pw-play`, silent when `prefs.sounds` is off). **Model:** `soundModel.ts` (`soundArgv` with the volume, `noticeDue`: notifications within a second make one sound, `lowMark`). **Test:** `soundModel.test.ts`.
- **Files:** `assets/sounds/*.wav`, the "felt" set from `~/Projects/tacet-prototype/sound/make.py`, picked by the user.
- **Played by:** `open`/`close` in `lock.screen` (`play` in `lock.ts`; unlock and lock, nothing for `--startup`'s scene), `close` in `closing`, `notice` in `toasts` (`arrive`: only for a toast that shows, never with the `suppress-sound` hint), `done` in `svc.timer` and `svc.pomodoro`, `warn` in `lowBattery.ts`.
- **Low battery:** `lowBattery.ts` `watchBattery` (from `app.ts`): a notification once at 20% and once at 10% while discharging.
- **Switch:** Settings › Sound › System sounds.

### `svc.animations` — all animations on or off
- **Code:** `service/animations.ts` — `reduceMotion`, `toggleReduceMotion()`. The only saved state is the gsetting `org.gnome.desktop.interface enable-animations`; a change (from anywhere) is applied to `Gtk.Settings` and to Hyprland (`hyprctl eval`). `conf/animations.lua` reads the gsetting on load, `desk.lua` `go` restores whatever was set, `wallpaper-set.sh` skips its transition.
- **Rule:** code that animates on its own tick callback checks `animationsOn()` (`core.motion`); `<Motion>` and CSS already do.
- **Used by:** `settings`.

---

## 3. Bar (`widget/bar/`)

### `bar.ready` — when the bar is there
- `widget/bar/barReady.ts` — `barReady` (a bar has painted, so its exclusive zone is in place; reset by focus mode, gives up waiting after `GIVE_UP`), `reportBar(win)`. **Used by:** `desktop.window`.

### `bar.menubar` — the menu bar (sizes: `MENUBAR` in `widget/bar/menubar/config.ts`)
- **Contract:** `docs/menubar/CONTRACT.md` (rulings, surfaces, interfaces). Spec: `~/Projects/menubar-prototype`.
- **Strip:** `menubar/MenuBar.tsx` (window `name="bar"`, namespace `menubar`; `bars`), `StripLayout.ts` + `stripModel.ts` (`fitTitles`), `Pips.tsx` (empty, `used`, `on`, `urgent`) + `workspaces.ts` over `modules/wsSlots.ts` (`slots`, `pruneUrgent`; test `wsSlots.test.ts`), `request.ts` (`ags request menubar toggle|open|close|state`; Super+Shift+M).
- **Shade:** `menubar/shade.ts` (own window `menubar-shade`) + `shadeModel.ts` (`shadeAlpha`, `columnMeans`, `gridLuminance`), read from the `.glw` file. It also feeds glass panels: `setWallSource`, `backdropChanged` in `glass/glass.ts`.
- **Edit scrim:** `createScrim` in `menubar/MenuBar.tsx` (own window `menubar-scrim`, shown in desktop edit mode; blur rule in `hypr/conf/shell.lua`), `.MenuBarScrim`, mixin `edit-scrim`.
- **Right side:** `status/index.ts` (order); `system.ts` + `statusModel.ts` (sound, Bluetooth, Wi-Fi, battery; `BatteryTitle.tsx`); `tray.ts`, `trayRows.ts`, `trayRowsModel.ts`, `TrayIcon.tsx`; `corner.ts` + `cornerParts.tsx` (active-only items, Control Center, clock); `TrayIcon.tsx` draws white glyphs with `trayGlyphModel.ts` (`glyphMask`, `inkBox`); `panel.tsx` (`panel`, `modulePanel`: panel content on the menus' card, through `FlatModules` in `core.modules` and `flatSurface` in `GlassSurface.tsx`), `panelParts.tsx` (`PanelRow`, `Head`, `Hairline`, `PanelButton`); `toggle.ts` (`togglePanel`, `ccHolder`).
- **Settings page:** `widget/settings/pages/menubar.ts` (`prefs.bar*`).
- **Tests:** `stripModel`, `shadeModel`, `statusModel`, `trayRowsModel`, `trayGlyphModel`.
- **Style:** `_menubar.scss`, `_barpanel.scss`, tokens `$mb-*`. **Hyprland:** rules `ags-menubar-*` in `hypr/conf/shell.lua`.

### `bar.menu` — menu engine
- **Code:** `widget/bar/menu/types.ts` (`Title`, `Menu`, `Panel`, `Row` with `Item.toggle`, `Slider`, `Player`; `MenuHost`), `engine.ts` (`createMenuHost`: one full-screen layer `menubar-host` per monitor), `view.ts` (`MenuView`, `HostLayout`), `keys.ts` (`keyText`, `parseKey`). No Gtk.Popover: it swallows the pointer and Hyprland fades it.
- **Model:** `menuTrackModel.ts` (hit test, aim triangle, press/release rules, placement). **Tests:** `menuTrackModel.test.ts`, `keys.test.ts`.
- **Style:** `_barmenu.scss`. `.mb-speck` must stay: GTK doesn't repaint an empty window.

### `bar.appmenus` — logo, app and Window menus
- **Code:** `widget/bar/menus/index.ts` (`leftTitles`), `target.ts` (which window; `sendKey`, `onWindow`, `toggleFloating`), `logoMenu.ts`, `windowMenu.ts`. The logo is `MARK` (`core.brand`).
- **Model:** `appMenuModel.ts` (`CURATED` apps and their shortcuts, `menusFor`, `sendable`). **Test:** `appMenuModel.test.ts`.
- **Hyprland:** `toggle_float` in `hypr/conf/binds.lua` (Super+V and Toggle Floating).

### `bar.glass` — the Liquid Glass engine (under `core.glass-surface`, tag `liquid-glass-v1`)
- **Flag:** `GLASS.enabled` in `glass/config.ts`. Off: no `gi://Glass` import, no `BarGlass`, no wallprep. Install steps: `native/glass/HANDOFF.md` › How to verify. Launcher copy: `native/glass/ags-launcher.sh` (→ `~/.local/bin/ags`).
- **Native helper** `native/glass/` (C, `gi://Glass`, installed to `~/.local` by `rebuild.sh`; the `~/.local/bin/ags` wrapper sets `GI_TYPELIB_PATH`/`LD_LIBRARY_PATH`): `glass-area.c` — `Glass.Area`, a GtkWidget with its own GdkGLContext rendering at true physical px (fractional scale). `FRAG_SRC`: smooth-min union of squircle SDFs, bezel height h(t)=(1−(1−t)⁴)^¼, Snell refraction (IOR, thickness), inward displacement, chroma, adaptive tint, clear-variant dim, inner edge shade, thin directional specular rim, outer shadow; opaque near pills (composited against the known backdrop), transparent elsewhere. `PARAM_NAMES` = the tunable names. Renders only when a setter changed a value. Debug: `pattern` param, `debug` property gates `texture`, `GLASS_TRACE=1` logs dirty reasons.
- `native/glass/wallprep/` (Rust, awww's Cargo.lock) — `glass-wallprep` writes `~/.cache/ags-glass/<output>.glw`: the exact pixels awww shows (decode + crop/fit/no/stretch + its filter).
- **TS:** `widget/bar/glass/config.ts` — `GLASS`, every tunable (shader params, tint, motion, wallpaper timing), `PRESETS`. `glass.ts` — `BarGlass`: `track(name, widget)`, rects read on the frame clock's `layout` (after), content resizes snap (one render), springs only for appear/press, lens ramp-in; `scan()` finds each shape's buttons and wires their state, `wanted()` maps state → highlight (on, hover, open, selected), `refreshHighlights()` retargets them; `request()` = `ags request glass-surface hide|show|stats`.
- **Model:** `glass/glassModel.ts` (`parseAwwwQuery`, `physicalDim`, `parseAwwwCache`, `lightGlass`, `busyFrost`, `stepSpring`, `settleDelay`, `highlightInk`, `stepDroplet`/`edgesOf`/`rectOfEdges`, `dropletShape`)` sends one shape per group, flowing pills stay solo). **Test:** `glassModel.test.ts`.
- **Style:** `_glasssurface.scss` (`.glass-area`, `.glass-accent`, `.glass-fill` are read by the shader).
- **Live checks:** `native/glass/tests/live/` — `smoke.sh` (pixel-exact pattern; `smoke.js`, `smoke_both.js`, `check.py`), `testwall.sh` (stripes/text wallpaper).
- **Build files:** `glass-area.h`, `meson.build`, `rebuild.sh`; `wallprep/Cargo.toml` + `wallprep/src/main.rs`; typings for `gi://Glass` in `widget/bar/glass/gi-glass.d.ts`.

### `bar.datemenu` — clock, notification center, calendar
- **Code:** `bar/modules/DatePanel.tsx` — `datePanel(close)`: the clock's panel, two columns: notifications (groups via `<For>`, scrolls in place, empty state) over rows for Do Not Disturb, Clear and settings, and the calendar. `dateMenuOpen` (toasts wait for it). Relative times tick only while open (`onVisible`). `DateCalendar.tsx` — always six weeks, chevrons, scroll to flip months, `reset()` on open. `Clock.tsx` — wakes once a minute (`schedule`) and catches up after suspend.
- **Model:** `widget/notifications/model.ts` (`groupByApp`, `notifSummary`, `relTime`); `widget/desktop/dates.ts` (`monthGrid`, `isoDay`).
- **Uses:** `notif.row`, `status/panelParts.tsx`. **Style:** `_datemenu.scss` (`.datemenu-panel`), `_barpanel.scss`.

### `bar.media` — player panel
- **Code:** `widget/media/Media.tsx` — `mediaState()`: the current player (re-picked on status changes), its `controls`, `scroll`, `playPause` and `modules`: `Now` (cover, title, artist, album, seek line between its times), `Transport` (shuffle · previous/play/next · repeat), and a checked `PanelRow` per player when there are several. `coverCss.ts` — cover-art background (shared with `cc.media`).
- **Model:** `widget/media/model.ts` (`fmtTime`, `pickPlayer`). **Test:** `model.test.ts`. **Style:** `_media.scss` (`.media-panel`), `core.modules`. CC mini player → `cc.menu`.

### `bar.privacy` — mic / camera / screen in use
- **Code:** `bar/modules/Privacy.tsx` — `privacyIcons` (one per active kind, on the bar while `svc.privacy` `level !== "none"`), `privacyModules`: a card with one line per app, and an `Action` that mutes the mic. **Style:** `_privacy.scss`, `core.modules`. wf-recorder is ignored here so it doesn't double the recording item.

### `bar.screenshot` — session toolbar
- **Code:** opened by the Control Center's Capture (`cc.menu`), Print and the launcher. `widget/screenshot/Toolbar.tsx`: `Key` buttons on one of the menu bar's cards (`.mb-menu`): mode (region/window/screen, exported `mode`/`setMode` state the overlay redraws on), photo/video, mic, fps (video only), timer, Capture. `capture()`: `shotTarget()` → `closeShot()` → delay → `screenshotGeometry` / `startRecording`.
- **Model:** `widget/screenshot/model.ts` (`TIMERS`, `nextTimer`, `timerLabel`, `FPS`, `nextFps`, `fpsLabel`, plus the session geometry: `hitTest`, `dragRect`, `CURSOR`, `defaultRect`, `geometry`, `windowAt`, `physicalCrop`). **Test:** `model.test.ts`.
- **Calls into:** `shot.capture` (photo), `svc.recorder` (video).
- **Style:** `styles/_screenshot.scss` (`.shot-bar`, `.shot-key`, `.shot-vr`, `.shot-go`) over `_barmenu.scss`.

### `bar.battery` — battery state and controls
- **Code:** `bar/modules/battery.ts` — power profiles via `powerprofilesctl` (`PROFILES`, `profile`, `setPowerProfile`), the charge limit over UPower D-Bus (`limitOn`, `hasLimit`, `toggleLimit`), `refresh()`. **Used by:** the battery menu (`status/system.ts`) and Settings' power page.
- **Model:** `bar/modules/batteryModel.ts` (`dur`, `batteryStatus`). **Test:** `batteryModel.test.ts`.

### `bar.pomodoro` — pomodoro panel
- **Code:** `widget/pomodoropill/PomodoroPanel.tsx` — `state` bridge from `svc.pomodoro`; `pomodoroPanel(close)`: `TimerCard` (time, `status` line, reset/skip, play inside the ring), the task field, `TodayCard` (a homogeneous stack: history, or the `Stepper` rows while `editing`), rows. `pomodoroTime`, `pomodoroTip`, `pomodoroActive` are the bar item's. `PomodoroStats.tsx` — `Streak`, `GoalBar`, `Heatmap` (18×7 weeks).
- **Model:** `widget/pomodoropill/model.ts` (`sessionOf`, `HEAT_*`, `heatCell`, `heatAlpha`). **Test:** `model.test.ts`. **Style:** `_pomodoro.scss` (`.pomo-panel`), `_barpanel.scss`; phases have no colour.

### `bar.tray`
- **Code:** `bar/status/tray.ts` (hides nm-applet/network/blueman, `HIDDEN`), `trayRows.ts` (the app's dbusmenu as menu rows), `TrayIcon.tsx`, `trayMarks.ts` (`trayMark`: hand-drawn glyphs by app name; an app without one gets its glyph from its tile). **Pure:** `modules/trayMenuModel.ts` (`plainLabel`, `bareAction`, `tidy`), `trayRowsModel.ts`, `trayGlyphModel.ts`, `trayMarks.ts`, each with a test. `_traymenu.scss` (`popover.menu`) is only GTK's own text-field menus, in the shape and selection of `core.glass-menu` on a solid panel.

---

## 4. Control Center (`widget/bar/quicksettings/`)

### `cc.menu` — the Control Center, one more menu of the bar
- **Code:** `ccMenu.ts` — `ccMenu(status)`: rows for `bar.menu`: brightness and volume (`lean` sliders), Output / Wi-Fi / Bluetooth (`beside`: the bar's own menus from `status/system.ts` as submenus; Output also has a slider per app, `appRows`), switches (Do Not Disturb, Keep Awake, Night Light, Mute Microphone), the player while there is one (`player`), Capture, Settings, Power. Airplane mode is in `settings` and the launcher. `powerItems.ts`: the session's rows, shared with the logo menu.
- **Model:** `ccMenuModel.ts` (`readingOf`, `besideRows`). **Test:** `ccMenuModel.test.ts`. **Style:** `_barmenu.scss` (`.mb-slider.lean`, `.mb-player`, `.mb-switch`). Spec: `~/Projects/menubar-prototype` ("Rows").
- **Opening:** `bar/status/corner.ts` `controlCenter` (its `opens` is the menu, or the power page while `page` says so), `status/toggle.ts` (`togglePanel`, `ccHolder`).

### `cc.shell` — state shared with other features
- **Code:** `cc.ts` — `page`/`setPage` (`cc`, `power`), `setHolder`, `closeCC`, `togglePage`, `glassModeUnder(column)` (for popovers of other widgets, over Hyprland IPC), `CELL`/`GAP`/`readSys`/`listDir`, `run()` (safe shell), night light (`setNightK`, `setNight`), grayscale (`setGray`, see `cc.theme`), airplane (`planeOn`/`checkPlane`/`setPlane`). `setNight`/`setPlane` are also called by launcher actions.
- **Model:** `ccModel.ts` (`glassModeFor`). **Test:** `ccModel.test.ts`.

### `cc.brightness` — backlight
- **Code:** `brightness.ts` — `brightness`, `hasBacklight`, `refreshBrightness`, `changeBrightness` (shared with `settings`; read from sysfs, set with `brightnessctl`, hidden without a backlight), `readBrightness()` (null without backlight or brightnessctl) / `setBrightness(pct)` (clamped 1–100, one brightnessctl at a time; callers pop the OSD themselves via `showBrightness`), shared with the launcher.

### `cc.theme` — dark mode, grayscale
- **Code:** `theme.ts` holds state/paths (`MODE_FILE`, `IDX_FILE`, `WALL_FILE`, `readFileOr`, `themeMode`) and `setTheme(mode)` (writes `~/.cache/theme_mode`, runs `~/.config/hypr/scripts/theme-apply.sh`), shared with the launcher `dark`/`light` actions. The controls are launcher actions (`grayOn`/`setGray` in `cc.ts`: Hyprland `decoration:screen_shader` = `~/.config/hypr/shaders/grayscale.frag` via `hyprctl eval`; the choice persists in `~/.cache/grayscale`, which `conf/look.lua` reads so reloads and reboots keep it; the live state is re-read on open).

### `cc.power` — power page (Super+X, Super+M; Log Out, Restart and Shut Down lead here)
- **Code:** `PowerPanel.tsx` — a `Row` per `POWER` op; `armed`, `press`, `pageKeys` (L/S/E/R/P; Esc takes back a press, then goes back to the menu). `Panel.tsx`: `Panel`, `Row`. **Model:** `svc.power`. **Style:** `_panels.scss` (`.armed`, `$arm-hold`, `.pnl-back`, `.pnl-key`), `_barpanel.scss`.

### `cc.devices` — Wi-Fi, Bluetooth and audio helpers, for the bar's menus and `settings`
- **Code:** `wifi.ts` (`networks`, `signal`, `security`, `saved`, `subline`, `connect`, `attempt`: the network being joined or that failed, `openNetworkSettings`; **Model:** `wifiModel.ts` `after`, `attemptText`, **Test:** `wifiModel.test.ts`), `bluetooth.ts` (`deviceIcon`, `listed`, `toggleDevice`, `wantScan(owner, on)`: one BlueZ discovery for both), `audio.ts` (`shortNames`, `outputIcon`, `byName`).

---

## 5. Notifications

### `notif.row` — one notification (shared)
- **Code:** `widget/notifications/NotifRow.tsx` — `safeMarkup`, icon `Tile`, `NotifRow` (app, summary, body, actions, dismiss / toast variant), `openOn` (click or Enter on a row). `open.ts`: `canOpen`, `openNotification` (the app's `default` action, its last used window comes forward, off the list).
- **Model:** `widget/notifications/model.ts` (`toastTimeout`, `relTime`, `groupByApp`). **Test:** `model.test.ts`.
- **Style:** `styles/_notifications.scss` (`.notif`, `.notif-tile`); `_mixins.scss` `notif-text`.
- **Used by:** `bar.datemenu`, `toasts`.

### `toasts` — notification popups
- **Code:** `widget/toasts/Toasts.tsx` — `show()` builds a toast in its own root, timeout (waits while the pointer is on it), a click opens it (`notif.row` `openNotification`), slide-in/out (`leave`) & slot collapse; DND filter (critical still shows); none while the notification center is open (`dateMenuOpen`, which also clears those showing); hidden with their time paused while any other menu is open in the corner (`cornerOpen`, `bar/menu/cornerOpen.ts`); window (`namespace="toasts"`, top, centred under the clock).
- **Style:** `styles/_toasts.scss`.

---

## 6. OSD

### `osd`
- **Code:** `widget/osd/Osd.tsx` — glyphs `G`, LED discovery `ledDir`, bar tween `animateTo`, `show`/`showText`/`present`, **volume** (`onVol`), **mic mute**, **caps lock / kbd backlight** (`readLeds`, sysfs poll), **brightness** (`showBrightness`, via `ags request osd-brightness`), window (`namespace="osd"`, bottom).
- **Model:** `widget/osd/model.ts` (`ledEvents`). **Test:** `model.test.ts`.
- **Style:** `styles/_osd.scss`.

### `river.pill` — the dictation pill
- **Code:** `widget/river/River.tsx` — `frame`/`run` (its clock: every frame while something moves, 30 a second in silence, none for a note at rest: `Meander.pace`), `refresh` (what River said → `press`, `show`, `leave`), `shellThings` (toasts, the bar's menus, `openPopovers` of `core.bloom`), `choose`/`put`/`follow` (its place: it fades out in one and in at the next, `veiled`), window (`namespace="river"`, overlay, no focus, empty input region, always `ROOM` × `TALL`). `widget/river/Water.ts` `water`: draws a `Scene` with GSK paths and measures its text.
- **Motion:** `widget/river/meanderModel.ts`: `Meander` (springs; `scene` gives the bank, five old courses, the stem, letters, ring, drops), `WATER` (its colours), `breadth` (how wide it will be). A port of `~/Projects/river/prototype/directions/meander.js`, which is the spec. **Test:** `meanderModel.test.ts`.
- **Model:** `widget/river/riverModel.ts`: `Message`, `step`/`view` (state; without a voice or words the pill goes at the key and an `empty` note stays unsaid), `parting` (why it goes: River only says `end`), `meter` (the voice above the room's noise, whose floor is kept between dictations; `voiced`: someone spoke), `spots`/`place`/`writing` (dodging). **Test:** `riverModel.test.ts`.
- **Service:** `svc.river` = `service/river.ts` (`listenToRiver`): listens on `$XDG_RUNTIME_DIR/river-pill.sock`, one JSON message per line; River connects and falls back to notifications when nobody listens. The messages are listed in `~/Projects/river/src/pill.rs`.
- **Style:** `styles/_river.scss` (its letters only). No blur and no fade by Hyprland: `river` is in `ags-no-anim` (`hypr/conf/shell.lua`).
- **Try it without speaking:** `~/Projects/river/lab/pill.py` plays states into the dock lab's shell.

---

## 7. Search-style cards (launcher family)

The launcher is the one search window; files and the clipboard are modes of it (their data lives in `files` and `clipboard`).

### `launcher`
- **Window:** `widget/launcher/Launcher.tsx` — sizes (`WIDTH`, `LIST_H`, `WINDOW_H`: the window never resizes, the panel grows inside it), `MODES` (buttons, Ctrl+number), `HINT`, `TYPED` (prefix shown as the leading icon); `search`/`fill(sum, late)` (a late fill keeps the row the user moved to), `sumRow` (sums; `qalc` after 40ms, guarded by `asked`), `onSelect` (footer keys, preview), `launch`, `go(mode, text)`, `show` (tint by `glassModeUnder` → `.over-windows`), `open`/`close`, `onKey`; `toggleLauncher(prefill?)`, `toggleLauncherMode(mode)` (`toggle-files`, `toggle-clipboard`: closes if that mode is showing, switches and keeps the query if another is). A second window, `launcher-away` (TOP layer), takes the click outside that closes it.
- **What a mode lists:** `widget/launcher/sources.ts` — `resultsFor(mode, q, sum)`, `everything` (top hit, Apps, Actions, Files, Clipboard), `appGrid`, `fileList`, `match`, `nearEmoji`, `findApps`/`findFiles`/`findActions`, `watchApps` (Gio monitors on XDG `applications` dirs; no rescan per open), `fileItem` (cached while open), `sumFor`, `emptyText`, `idOf`, `warmSources`.
- **Drawing:** `sectionList.ts` (`SectionList`: sections of rows or grid cells, one selection, `move`/`step`/`reveal`; a long list binds its first `FIRST` rows with the key and the rest after `REST_MS` or the first ↓; `COLS`) · `rows.ts` (`Row`, `GridCell`, `Message`: built once, `bind` sets only what changed; `Row.refresh` for a live level, switch or countdown; `draggedOf`).
- **Memory:** `store.ts` — use counts (`~/.cache/ags-launcher.json`, also read by `dock.store`) and picks per query and past searches (`~/.cache/ags-launcher-recall.json`): `picked`, `searched`, `searches`, `booster`, `usedScore`. Commands, clipboard entries and what was typed to find them are never stored.
- **Benchmark:** `widget/launcher/bench.ts` — `launcherBench(queries)` (`ags request launcher-bench fire /notes`, in `scripts/dock-lab` only): JSON timings of opening (`shown` = the compositor's presentation time), typing, late results and ↓ through the window, its `Gtk.Entry` and its key controller, so it survives a rewrite of the UI.
- **Modes:** everything · Ctrl+1 apps (grid) · Ctrl+2, `/` or Super+Shift+F files · `,` PDFs only (Super+O; the last `RECENT_PDFS` until you type) · Ctrl+3 actions · Ctrl+4 or Super+Shift+V clipboard · `=` calc · `:` emoji (Super+.) · `>` shell (Shift+Enter runs in kitty). A prefix typed at the start switches mode (`takeMode`); Backspace on an empty field, or the lit button, returns to everything. No web search.
- **Keys:** ↵ · ⇧↵ `alt` · Alt+↵ `extra` · ↑↓ (and ←→ in a grid or on a level) · ↑ in an empty field lists past searches (`past`) · ⇧Del deletes a clipboard entry · Tab completes the top hit's name · Ctrl+C copies a file row's path · Esc. Drag a file row into any window (`core.filedrag`) or an app row onto the dock (`dock.drop`); `held` keeps late results out until the drag ends.
- **Actions:** `actions.ts` `liveActions()` — every action by name with its state: levels (`adjust`), switches (`on`, `stay`), running timers (`live`, refreshed each second), the rest run and close. `typedActions(q)` adds rows for what was typed with a value and for what the list lacks (mute, media). The lab shares the real Wi-Fi, Bluetooth, brightness and power: never act on those rows there.
- **Typed actions:** grammar in `actionsModel.ts` `parseAction` (commands resolve by 3+ char prefix, `bt`/`dnd` exact only; table `COMMANDS`):
  - `timer 10m [label]` / `timer 1h30 tea` / `timer 5 min tea` (`parseDuration`: `10m` `1h30` `90s` `1.5h` `1:30` bare = min) · `timer` alone lists running timers → `svc.timer`
  - `vol 30` / `vol +10` · `brightness 50` / `-10` · `mute` / `unmute` / `mic [mute|unmute]`
  - `wifi|bt|dnd|night|airplane|caffeine [on|off]` · `dark` / `light` / `theme dark`
  - `lock` `suspend`/`sleep` `logout` `reboot` `shutdown`/`poweroff` (`risky`: a second Enter within `ARM_HOLD` confirms, `powerItem`/`Item.confirm`; never the top hit, preselected only when typed in full, `firstSel`)
  - `play` `pause` `next` `prev` · `screenshot` · `record` · `pomo` (toggle) / `pomo pause|stop` / `focus` / `focus 25 [task]`
  - Rows: `actions.ts` `actionItems(intent)` → per-kind builders. Each shows the outcome before Enter ("ends 14:32"); missing tool/device → no row. `refreshActions()` caches brightness + caffeine state on open. `dock show|hide|left|right|bottom` and `dock magnify on|off` (`dockItems`, the whole phrase only) call `visibilityRequest` and `dock.store` `update`. Calls the shared helpers in `cc.theme`, `svc.caffeine`, `svc.power`, `cc.sliders`, `cc.shell`, `svc.recorder`, `svc.pomodoro`, `svc.timer`.
- **Preview pane:** `preview.ts` — `PreviewPane` (swaps when the new content is ready, `Gio.Cancellable` per selection), `loadPreview(path, scale, cancel)` (image, text, a PDF's first page through `pdftoppm` → `~/.cache/ags-pdf/`, else a large icon), `pane`, `imageVisual`, `textBox`; also `listRecent`, `addRecent`, `fileIcon` (one icon kept per ending).
- **Logic (pure, each with a `*.test.ts`):** `searchModel.ts` (`fold`, `score` tiers, `scoreAny` (words we chose, `OWN_WORD`, count for more than an app's own keywords), `kindWords` ("terminal" → kitty, from desktop categories), `fileLean`/`codeLean` (files behind apps and actions for the top hit, source code behind documents; not when an ending is typed), `scoreFile`; typos: `speller` (weighted edit distance: swaps, doubled letters, neighbour keys), `pathSpeller` (files with their folders); `Top` (typos only when nothing typed matches), `withoutTypos`, `learn`/`taught`/`boost` (picks share a query's bonus, count in full from the second on, fade over 30 days, and also count for longer and shorter forms of the query), `sections`, `firstSel`, `keepSel`, `completion`, `linesOf`/`moveLine`, `remember`) · `model.ts` (`Item`, `Mode`, `takeMode`, `looksLikeMath`, `arithmetic`, `qalcExpr`, `cleanCalc`, emoji parse/search, frecency `bump`/`rank`, `footerActions`) · `actionsModel.ts` · `filesModel.ts` (`matchRecent`, `mergePaths`, `previewKind`, `firstLines`, `formatSize`, `kindOf`, `whenText`, `tildePath`, `fitSize`, `uriList`).
- **Data:** `widget/launcher/emojiData.ts` is generated by `gen-emoji.ts` (one-off Node script; commit the output).
- **Style:** `_launcher.scss` (no transitions at all): `.lnch` (`.over-windows`), `.lnch-field`, `.lnch-modes`, `.lnch-head`/`.lnch-more`, `.lnch-row` (`.hit`, `.tall`, `.sel`), `.lnch-cell`, `.lnch-level`, `.lnch-switch`, `.lnch-pane`, `.lnch-message`, `.lnch-foot`, `.lnch-key`; tokens `$launcher-glass*`, `$launcher-rim`.

### `files` — the file list
- **Code:** `widget/files/fileList.ts` — `openPath` (Yazi for dirs, `xdg-open` for files), `showInFolder`, `openTrash` (all through `yazi()`: kitty with class `yazi-files`, env read by `~/.config/yazi/init.lua`); the list in memory: `fileIndex()`, `isIndexing`, `indexFiles()` (one `fd` run over `$HOME` → `~/.cache/ags-files.txt`, shared by concurrent callers, loaded in idle steps), `warmIndex()` (startup). Pure: `fileIndexModel.ts` `FileIndex` (`build`, `search`), test `fileIndexModel.test.ts`.
- **Opening the Trash:** `openTrash` first runs `dropStaleRecords` (`widget/files/staleTrash.ts`): home Trash records without an item, older than a minute, are deleted, because Yazi 26.9.1 hangs on "Loading…" over them. Pure: `staleTrashModel.ts` `staleRecords`, test `staleTrashModel.test.ts`.
- **Show in folder from other apps:** `widget/files/fileManager.ts` `ownFileManager()` (called from `app.ts` `main()`) owns `org.freedesktop.FileManager1` on the session bus (`ShowFolders`, `ShowItems`, `ShowItemProperties`); with the shell down, D-Bus starts Nautilus instead.
- **Files app:** `~/.config/yazi/` (config, theme, `applications/yazi-files.desktop` linked into `~/.local/share/applications`). Right-click menu, double click to open: `plugins/context-menu.yazi/main.lua` (`main_menu` and `sub` build the items, `run` holds the actions, `setup` wraps the mouse functions). Super+E in `ext.hypr.binds`, `kitty-glass` and `scroll-kitty` rules cover its class.

### `clipboard` — clipboard history
- **Data:** `widget/clipboard/clips.ts` — `loadClips` (cliphist list in memory; read on open), `clipItems` (copy, delete), `thumb` (32px tiles in `~/.cache/ags-clip`, one decode at a time), `clipPreview`; pure `clipsModel.ts` (`parseClips`, `findClips`), test `clipsModel.test.ts`. Shown by `launcher`.

### `wallpapers` — wallpaper picker
- **Code:** `widget/wallpapers/Wallpapers.tsx` — source `~/Pictures/Wallpapers`, thumbs cached in `~/.cache/ags-wp` (240×135); `listImages`/`texture`; grid `render()` + idle thumbnail fill; `open`/`close`; `apply()` → `~/.config/hypr/scripts/wallpaper-set.sh`; window (`namespace="wallpapers"`).
- **Style:** `styles/_wallpapers.scss`.

---

## 8. Screenshot (`widget/screenshot/`)

### `shot.capture` — the screenshot session & capture
- **Behaviour:** GNOME-style. The dimmed overlay and the toolbar open together; nothing is captured until Capture / Enter / Space (Esc closes). Region: an editable rect (8 handles resize with flip-through, inside moves, outside redraws; a drag under 6px restores the previous rect), kept for the ags session. Window: the window under the pointer (starts on the focused one), a click locks it. Screen: outline only.
- **Code:** `Screenshot.tsx` `Screenshot()` — overlay `namespace="shot"` (no anim, no blur, keymode ON_DEMAND: EXCLUSIVE would take the pointer from the toolbar); window-mode `hyprctl clients/monitors -j` once per session (`loadWindows`); capture with `grab()` (full: `grim`; region/window: 1:1 `grim -o` cut by `magick` at `physicalCrop` pixels, since `grim -g` resamples on fractional scale) → `~/Pictures/Screenshots`, copy with `wl-copy`, then preview (`capture`); `openFn`/`closeFn`/`targetFn`; keys + motion/drag gestures.
- **Overlay drawing:** `Selection` — dim + outline + handles + size label as GPU render nodes (`vfunc_snapshot`, `append_color`/`append_layout`); never a cairo `DrawingArea` (a full-screen CPU surface per drag frame stutters).
- **Exports:** `openShot`, `closeShot`, `shotTarget`, `screenshotRegion` (opens in region mode), `screenshotFull`, `screenshotGeometry`.
- **Style:** `styles/_screenshot.scss` (`window.Shot`).
- **Verify:** `ags request toggle-shotmenu` then `hyprctl layers -j` must list `shot` before `shotmenu` (toolbar on top); `wtype -k Escape` must close it (keyboard on `shot`). Clicking the toolbar can only be checked by hand (see `core.app`, driving the live shell).

### `shot.preview` — post-capture toast
- **Code:** `Screenshot.tsx` `ShotPreview()` — thumbnail, Copy / Edit (`satty` if installed) / Open actions, slides in from the edge (`namespace="shotpreview"`).
- **Style:** `_screenshot.scss` (`.shot-toast`, `.shot-thumb`).

### `shot.toolbar` → see `bar.screenshot`.

### `shot.menu` — the session's toolbar window (Print key)
- **Code:** `widget/screenshot/ShotMenu.tsx` — `<Toolbar>` in a bottom-anchored overlay layer, `namespace="shotmenu"` (blurred), keymode NONE (`shot` has the keyboard). It stays above `shot` through the `order = -1` layer rule (lower = nearer the top) in `hypr/conf/shell.lua`. `toggleShotMenu` opens / closes the whole session ← IPC `toggle-shotmenu` in `app.ts`.
- **Style:** `_screenshot.scss` (`window.ShotMenu`).

---

## 10. Desktop widgets (`widget/desktop/`)

Architecture & rules: `DESIGN.md › Desktop widgets`. Style: `styles/_desktop.scss` (selectors below).

### `desktop.state` — edit mode & visibility
- **Code:** `state.ts` — `editing`/`setEditing`, `uncovered` (no tiled/fullscreen window), `live` = edit mode or uncovered.
- **Touches:** `bar.menubar` (`createScrim`), every ticking widget.

### `desktop.layout` — grid model (pure)
- **Code:** `layout.ts` — constants `CELL`/`GAP`/`MARGIN`/`SPANS`; `gridFor`/`NOMINAL`; px↔cell `cellToPx`/`pxToCell`; `fits`, `nearestFree`, `firstFree`; `nearestSize`; `reflow`; `adapt` (re-anchor onto another grid on a scale change, touching widgets as groups); `makeId`, `serialize`, `parseExtent`, `parseLayout`.
- **Test:** `layout.test.ts`.

### `desktop.catalog` — widget kinds (pure)
- **Code:** `catalog.ts` — `CATEGORIES`; `CATALOG` (motion, todoist, clock, calendar, system, note, goal, countdown: name, category, sizes, default); `entry`/`sizesOf`/`search`; `SIZE_NAMES`; `DEFAULT_LAYOUT`.
- **Test:** `catalog.test.ts`.
- **Adding a widget kind:** entry in `catalog.ts` + render (and optional editor) in `registry.ts` + file in `widgets/` + styles in `_desktop.scss`.

### `desktop.registry`
- **Code:** `registry.ts` — `RENDER` (kind → component), `EDIT` (goal, countdown, todoist), fallback label.

### `desktop.store` — persistence
- **Code:** `store.ts` — `~/.local/state/ags/desktop.json` (widgets + the grid they were arranged on); `load` (corrupt → `.bak` + default); `saved`/`extent` vs shown `items`; `setGrid` adapts without saving; debounced atomic `save`; API `setGrid`, `slotFor`, `add`, `move`, `resize`, `remove`, `setConfig`.

### `desktop.window` — the desktop layer
- **Code:** `Desktop.tsx` — `toggleEditWidgets`; `DesktopArea` (holds the `Gtk.Fixed`, asks for no size, reports the surface's → `setGrid`; no cards before the first report); mapped after the bar (`barReady`, `bar.ready`); ghost slot `createGhost`; right-click `desktopRows` in the shared `createDeskMenu` (`menu.ts`, also every widget's menu; the current wallpaper as a `bloomThumb` button, from `awww query`, and Edit Widgets); frame sync with store (`sync`); click on empty desktop (`onEmpty`); gallery drag-out proxy & drop (`Proxy`, `drop`); window in `Desktop()` (BOTTOM ↔ TOP in edit mode, `apply`). It has the keyboard only while a note is typed in, a desktop menu is up (`menuUp`, `onMenuUp` in `menu.ts`) or in edit mode (`keys`): a layer that always may have it takes it from the window in use at every shell start. It lets go when the pointer leaves (not while a menu or form is up: those are surfaces of their own) or a window opens.
- **Style:** `_desktop.scss` (`window.Desktop`, `.dw-ghost`, `.dw-proxy`); menus are `core.glass-menu`, `_deskmenu.scss` (`.bloom-wall`, editor fields).

### `desktop.frame` — one widget card
- **Code:** `Frame.tsx` — types `Ghost`/`Host`/`Frame`, `THRESHOLD`, `BLEED`; `blocksDrag`; `createFrame` (content `build` per size, `place`). Inside `createFrame`, under section comments:
  - `desktop.frame.drag` — `── drag to move ──`
  - `desktop.frame.resize` — `── corner handle to resize ──`
  - `desktop.frame.remove` — `── edit-mode remove badge ──` (`removeAnimated`)
  - `desktop.frame.menu` — `── right-click menu ──` (`menuRows`, opened through `host.menu`: name header, size `bloomPills`, edit, remove); the "Edit Widget…" popover is `editorPopover` in `widgets/editor.ts`, shown by `openEditor` (`desktop/menu.ts`)
  - `desktop.frame.lifecycle` — `── lifecycle ──` (resize morph, reflow glide, dispose)
  - `previewCard` (gallery miniature)
- **Style:** `_desktop.scss` (`.dw-card`, `.dw-frame`, `.dw-resize`, `.dw-remove`).

### `desktop.gallery` — widget gallery sheet
- **Code:** `Gallery.tsx` — `PREVIEW_SCALE`; `Scaled` miniature; `sampleConfig`; `Gallery()`: `tileFor` (size picker, click-to-add & drag), `refresh` (filter), sidebar search + categories, fade while dragging; `cover` says where the sheet is, and `DesktopArea` in `Desktop.tsx` leaves that out (redrawn through `Motion.onPose`).
- **Style:** `_desktop.scss` (`.dw-gallery`, `.dw-gal-*`), with `app-find`, `app-nav`, `app-segments` from `_mixins.scss`, shared with `settings`.

### Widgets (`widget/desktop/widgets/`)
Shared: `types.ts` (`WidgetProps`, `Config`), `common.ts` (`label`, `box`, `head` = name, quiet reading and hairline, `tellIfCut`, `notice` = empty or problem state, `Ring`, `EmptyState` for Goal, `onNewDay`), `draw.ts` (GSK paths: `roundRect`/`ring`/`bars`, `canvas`, `tickWhile`, `tween`), `editor.ts` (`editorPopover`, `field`). Shared styles `_desktop.scss` (`.dw-card`, `.dw-body`, `.dw-sub`, `.dw-big`, `.dw-ring`, `.dw-empty-*`, and the `$widget-*` inks over `.mb-head`/`.mb-hr`/`.mb-row`/`.mb-note`, whose geometry is in `_barmenu.scss`); colours are the `$widget-*` tokens in `_tokens.scss`.

| ID | File | What | Style (`_desktop.scss`) |
|---|---|---|---|
| `desktop.w.clock` | `Clock.tsx` | S analog (sweeping second hand, `tickWhile`), M digital | `.dw-clock*` |
| `desktop.w.calendar` | `Calendar.tsx` | S date tile, L month grid (uses `dates.ts`) | `.dw-cal-*` |
| `desktop.w.system` | `System.tsx` (`Gauge`) | S four rings, M a row of larger ones; polls only while `live` | `.dw-system`, `.dw-sys-*` |
| `desktop.w.note` | `Note.tsx` | Note under its head, debounced save into config | `.dw-note*` |
| `desktop.w.goal` | `Goal.tsx` | Vision image + title/caption (without a picture: head, `EmptyState`, caption as a note); async cover decode; editor with file chooser | `.dw-goal*` |
| `desktop.w.countdown` | `Countdown.tsx` | Days until a date as the large reading; its ring is the head's reading (S) or beside the number (M); editor | `.dw-big`, `.dw-countdown` |
| `desktop.w.todoist` | `Todoist.tsx` | The tasks of one Todoist filter as one of the bar's menus: name and count, a group per comma part, rows (flag = p1, date warns when overdue); a click on the circle (`CIRCLE_W`) completes the task with a moment to undo, on the rest of the row opens it; `editTodoist` with name, filter and the saved filters (`svc.todoist`) | `.dw-todoist` in `_barmenu.scss` and `_desktop.scss`, `.mb-*` |
| `desktop.w.motion` | `Motion.tsx` | Filter capsule (Overdue / Today / Upcoming = next 13 days) with the picked one's count in the head, scrolling menu rows (dot and date warn when overdue); row opens Motion (`svc.motion`) | `.dw-motion*`, `.dw-task-*` |
| `desktop.editor` | `editor.ts` | "Edit Widget…" popover | `.dw-editor*`, `.dw-field*`, `.dw-button`, `.dw-done` (in `_deskmenu.scss`) |

- **Dates model:** `widget/desktop/dates.ts` (`isoDay`, `daysUntil`, `countdownWords`, `progressBetween`, `monthGrid`). **Test:** `dates.test.ts`. Also used by `bar.datemenu`.

---

## Dock (`widget/dock/`, `scripts/dock-lab/`)

### `dock.lab` — isolated test lab
- **Code:** `scripts/dock-lab/` (`README.md` has the commands and warnings). A nested Hyprland on a headless output with its own runtime, state, data dirs, D-Bus and a throwaway copy of dconf (`~/.config/dconf/dllab`); it runs the shell and `hypr/` files of the checkout the scripts are in.
- **`start.sh [scale|--visible]`:** boots the lab (`lab.lua` is its Hyprland config), prints `lab up: HEADLESS-1 1920x1080 scale 1`. **`shell.sh`:** (re)starts the shell inside it (`shell.sh stop` stops it). **`env.sh`:** sourced in `( … )`, points `hyprctl`, `grim`, `ags`, `wtype` at the lab and sets `$DOCKLAB_DIR`. **`stop.sh`:** tears the lab down. **`vpointer.py`:** one virtual pointer device per call (`move x y [steps]; down; up; click; sleep ms`).

### `dock.models` — pure dock logic (`widget/dock/`, no `gi://`, each with a `*.test.ts`)
- `types.ts`: shared types (`Item`, `AppGroup`, `Win`, `Rect`, `Position`); import with `import type`.
- `configModel.ts`: config defaults, clamping, `normalize`/`parseConfig`/`serializeConfig`, `TIMING` (dwell delays: `reveal` 250ms edge rest, `scrollIdle`). Test: `configModel.test.ts`.
- `groupModel.ts`: `identify`, `groupWindows` (Hyprland clients → app groups, `MIN_WORKSPACE`). Test: `groupModel.test.ts`.
- `itemsModel.ts`: `stableOrder`, `pushRecent`, `withLeaving`, `composeItems` (groups → the dock's item list). Test: `itemsModel.test.ts`.
- `layoutModel.ts`: `metricsFor`, `thickness`, `layout` (geometry, magnification), `hitTest`, axis mapping. Test: `layoutModel.test.ts`.
- `settingsModel.ts`: `ROWS` (the settings page's rows: segments, switches, sliders), `sliderValue` (snap/clamp), `sliderText`, `patchFor`. Test: `settingsModel.test.ts`.
- `urgentModel.ts`: `markUrgent`, `markActive`, `keepLive` (urgency from Hyprland's raw `urgent>>ADDR` event; cleared only when the window becomes active). Test: `urgentModel.test.ts`.
- `rampModel.ts`: retargetable ramps (`retarget`, `valueAt`) and the launch/urgent hop (`bounce`, `bounceHeight`, `bounceStop`). Test: `rampModel.test.ts`.
- `hideModel.ts`: `wants`, `step`, `fire` (auto-hide visibility reducer). Test: `hideModel.test.ts`.
- `clickModel.ts`: `decide` (click to `Action`), `cycle` (window order), `scrollSteps`. Test: `clickModel.test.ts`.
- `activeModel.ts`: `focusedAddress` (the window that really has focus: the compositor's active address, not `focusHistory === 0`), `activeFromEvent` (`activewindowv2` args). Test: `activeModel.test.ts`.
- `launchModel.ts`: `guardLaunch` (a plain click on an app that is still starting does nothing; middle/Shift pass). Test: `launchModel.test.ts`.
- `pressModel.ts`: `pressKind`, `inside` (a press beside the body is nobody's; right-click opens settings only inside the body). Test: `pressModel.test.ts`.
- `scrollModel.ts`: `scrollBurst`, `FRESH_SCROLL` (touchpad remainder per icon, dropped after `TIMING.scrollIdle`). Test: `scrollModel.test.ts`.
- `reorderModel.ts`: `dropIndex`, `placeAt`, `isRemoval`, `isRemovable` (only a pinned, non-`class:` app shows "Remove") (drag reorder). Tests: `reorderModel.test.ts`, `removableModel.test.ts`.
- `minimizeModel.ts`: `record`, `forget`, `reconcile`, `ordered`, `parseMin` (hidden-window bookkeeping), `restoreSet`, `thumbCrop` (the part of the window a thumbnail shows), `cornerSize`, `thumbRects` (thumbnail geometry on physical px). Test: `minimizeModel.test.ts`.
- `badgeModel.ts`: LauncherEntry and notification badges, and their geometry (`dock.badges`). Test: `badgeModel.test.ts`.
- `audioModel.ts`: stream matching, show/hide timing and disc geometry (`dock.audio`). Test: `audioModel.test.ts`.
- `genieModel.ts`: `devicePx`, `covered`, `opacityOf` (what a minimize effect needs to know of a window). Test: `genieModel.test.ts`.

### `dock.service` — windows, apps, actions
- **Code:** `widget/dock/service.ts`: `items`, `windows`, `activeAddress` (accessors, published only when a JSON signature changes; `activeAddress` is `activeModel.ts` `focusedAddress` of the `activewindowv2` address kept in `lastActive`, so it is null on an empty workspace); `run`, `launch`, `focusWindow`, `closeApp`, `killApp`, `onLaunch` (+ `refresh`, `actionsOf`, `launchAction`, `gatherApp`, see `dock.menu`). One `j/clients` query per event burst (`queue`/`query`, never two in flight). Session (`recent`, `order`) in `$XDG_RUNTIME_DIR/ags-dock-session.json`. `debug.ts` `state` lists `items`. Urgency: the raw `event` handler in `service.ts` (not the typed `urgent` signal, whose client can be null) feeds `urgentModel.ts`.

### `dock.surface` — layer window and static renderer
- **Code:** `widget/dock/Dock.tsx`: `Dock()` (keeps one window per enabled/position/always-mode, recreated when that key changes; called from `app.ts` `main()`), `createDock` (owns windows only), `dockSnapshot` (screen-space rects for `debug.ts` `state`), `dockStats`, `dockPointer` (screen px → surface, same path as real motion). `controller.ts`: `DockController` (pointer/click/hold controllers on the strip, `hitAt`, `rects`, `schedule` adds one strip tick callback (`tick`: `strength` ramp via `retarget`/`valueAt`, `build(now)`, self-removes when the ramp is `done` and no pointer move within `MOTION.base` (`lastMoveAt`)), `setPointer`/`hovering` hysteresis, `regionRect`/`applyRegion` input region (rest body→edge, grows to the magnified envelope while hovering), `fixedFor`/`assetFor` caches, presence animations (`setItems` keeps `shown` = items plus those leaving, one `presence` ramp per key, `prune`; the first `setItems` doesn't animate; leaving items fail `hitAt`), launch hop (`onLaunch` → `hops`, `launching`, `finishLaunch` on a new window or `TIMING.launch`; `launching` is kept even with `bounce` off because `activate` uses it in `guardLaunch` against a double-click launch; the `pressed` handler asks `pressKind` and denies the sequence for a press beside the body) and urgent hop (3 hops when an app gains an urgent window; both need `config.bounce`; `animating` keeps the tick alive), `stats`, `invalidate`, `activate` → `decide`/`run`, stack `openPath`, trash `nautilus --new-window trash:///`; hover label text from `nameOf`). `DockStrip.ts`: `DockStrip` (`AgsDockStrip`, paints a `DockFrame`; colours read from the `.dock-c-*` probe labels, `PROBES`). `frame.ts`: `DockFrame`, `DrawIcon`. Sharpness: when nothing moves (`still` in `build`) or the zoom follows the pointer (`zooming`) each icon is drawn unfiltered (`DrawIcon.exact`) on whole physical pixels (`pixelRect` in `layoutModel.ts`), also while magnified; icons that hop, appear or are dragged are scaled with LINEAR, never mipmaps (blurry). `textures.ts`: `iconTexture` (lazy, one decode per low-priority idle, at most `CACHE_MAX`), `iconTextureNow` (decodes at once: the magnified icons `TIMING.sharpen` after the pointer stops), `warmIcon` (every zoom size in the background, read by `iconTextureCached`), `iconFor`, `onTexture`.
- **Style:** `styles/_dock.scss` (`window.Dock`, `.dock-edge`, `.dock-strip`, `.dock-c-*`).
- **Side docks and monitors (T12):** `Dock()` keeps one `createDock` per target monitor (`config.monitors`: `primary` = first of `app.get_monitors()`, `all` = every one) and rebuilds when `position`, always-or-not, `monitors` or the display's monitor list changes (`items-changed`, debounced by `REBUILD_DELAY`; each teardown disposes controller, `Visibility`, trigger window and subscriptions). `lives` holds every dock window; `primary()` (the first) is what `dockSnapshot`/`dockPointer`/`dockMenu`/`dockStats` and `debug.ts` `state` (`docks` = window count) drive. A side dock is anchored that edge + top + bottom, `length` is the allocated height (Hyprland sizes it below the bar, so `origin()` ends at the monitor's bottom), surface width is `acrossFor` (`envelope(ICON_MAX, mag)` + `SIDE_LABEL - LABEL_SPACE` = 220px of label room). `controller.ts`: `surface`/`surfaceBox` (last allocation, so `restBody`/`restSize` use the same length as `build`), `menuAnchor` (placeholder menu hangs on the body's edge, level with the click), `openMenu("settings")`; `fixedFor` → `fitIconSize` decides the drawn size (config keeps the wanted one).

### `dock.badges` — badges and progress
- **Code:** `widget/dock/badges.ts`: `badges` (accessor: app key → `Badge`), `watchBadges` (called by the `DockController` constructor): the session-bus `com.canonical.Unity.LauncherEntry` `Update` signal and `AstalNotifd` (`notified`, `resolved`), recomputed also on `items`/`activeAddress`; a focused app's notifications are read, history from before the shell started is ignored, an app's entry is dropped when its last window closes. `controller.ts`: `setBadges` (`marks`, `MOTION.fast` opacity ramps, `fading` keeps the tick alive), `asking`/`hopUrgent` (a LauncherEntry `urgent` uses the urgent dot and hop). `DockStrip.ts`: `badge`, `progress`, `pill`, `inkOf`; `DrawIcon.badge`/`badgeAlpha`/`progress`/`progressAlpha`, `DockFrame.size` in `frame.ts`. `debug.ts` `state` items carry `badge`, `progress`.
- **Logic:** `widget/dock/badgeModel.ts`: `entryKey`, `mergeEntry`, `unseen`, `isOwn` (Pomodoro, Timer and Trash notifications badge nothing), `badgeFor`, `composeBadges`, `badgeMetrics`, `barRect`, `barInset`, `fillRect`. **Test:** `badgeModel.test.ts`.
- **Style:** `styles/_dock.scss` (`.dock-c-badge`, `-badge-ink`, `-badge-ring`, `-track`, `-track-edge`, `-progress`): neutral ink; red is only the urgent dot.

### `dock.audio` — per-app audio indicator and mute
- **Code:** `widget/dock/audio.ts`: `audio` (accessor: app key → `playing`/`muted`), `watchAudio` (called by the `DockController` constructor; AstalWp `stream-added`/`stream-removed`, each stream's `notify::state`/`mute`, `items`/`windows`), `identify` (one `pw-dump` per batch of new streams: the initial node state AstalWp doesn't report, and the client's pid and binary), `assign` (streams → dock keys), `apply` (the one-shot `TIMING.audioShow`/`audioHide` timers in `configModel.ts`), `streamsOf`, `toggleMute`. `controller.ts`: `setAudio` (`sounds`, `MOTION.fast` opacity ramps), `glyphAt` (the disc is its own button: `muting` in the click gesture, no drag, no preview; "Mute <app>" label), headroom in `regionRect`. `DockStrip.ts`: `disc` (also the hit test's rect), `speaker`, `capsule` (geometry shared with the badge), `glyph` (font from the `audio-ink` probe, which `Dock.tsx` gives the `icon` class). `DrawIcon.audio`/`audioAlpha` in `frame.ts`. `Menu.tsx` `build`: the Mute/Unmute row. `debug.ts` `state` items carry `audio`.
- **Logic:** `widget/dock/audioModel.ts`: `soundOf`, `muteNext`, `hold`, `fired`, `hintsOf`, `pidOf`, `ancestors`, `ppidOfStat`, `isShell`, `matchStream`, `glyphPx`, `discRect`, `hitRect`. **Test:** `audioModel.test.ts`.
- **Style:** `styles/_dock.scss` (`.dock-c-audio-ink`; the disc reuses the badge's and the progress hairline's probes): neutral ink, dark while playing, inverted when muted.

### `dock.drag` — reorder, remove and resize by dragging
- **Code:** `widget/dock/drag.ts`: `DockDrag` (state and geometry of one drag, no GTK: `beginReorder`/`beginResize`, `move`, `arrange` (the row without the dragged icon, plus placeholder slots from `placeGaps`), `ghost` (the lifted icon at `LIFT`, or settling/fading after `release`/`settleInto`), `step`, `busy`, `abort`). `controller.ts`: a `Gtk.GestureDrag` (`drag-begin`/`drag-update` past `DRAG_SLOP`/`drag-end`/`cancel`) claims the sequence, `beginDrag` (app icon of the apps section → reorder; separator → resize), `dragTo`, `endDrag`, `cancelDrag` (Escape, cancelled gesture, `reset`), `dropIcon` (`pinnedAfterDrop` → `update({pinned})`, or unpin when `isRemoval`; the "Remove" label comes from `DockDrag.removes` = `removal` and `removable` (`isRemovable` at `beginReorder`); the icon's slot grows back as the placeholders fade), `slotRect`, `setCursor` (`ns-resize`/`ew-resize` over a separator), `cells` (what each layout slot holds; null is a placeholder), `build` paints the resize preview at `fitIconSize(…, drag.want, …)` from the textures it already has, `assetFor` keeps the previous textures until a new size's arrive, `onDrag`. `reorderModel.ts`: `DRAG_SLOP`, `pinnedAfterDrop`, `placeGaps`, `resizedSize` (+ `dropIndex`, `placeAt`, `isRemoval`; test: `reorderModel.test.ts`). `Dock.tsx`: `onDrag` → `vis.hold("drag")` (this dock's `Visibility`) and keymode ON_DEMAND (Escape key controller on the window); `acrossFor`/`setAcross` (the surface is permanently `envelope(ICON_MAX, mag)` tall, 202px at defaults, so a resize drag never resizes it), `fit` (sets the exclusive zone from `controller.restSize()` on commit, never during a resize drag).
- **Why the surface is tall:** Hyprland animates a layer's geometry (`layers` leaf in `hypr/conf/animations.lua`), so a surface that grows at drag begin would drop the dock below the screen edge for 320ms and skew the pointer's coordinates; a `no_anim` layer rule would kill the dodge/autohide slide. The input region keeps the empty part click-through.

### `dock.drop` — drops from outside
- **Code:** `widget/dock/dropModel.ts` (pure; test `dropModel.test.ts`): `APP_DRAG_PREFIX` (`ags-app:`), `APP_MIME` (`application/x-ags-app`), `appFromText`/`appFromPath` (desktop id, `.desktop` stripped), `fromEntries`/`fromText` → `Payload` (`apps`, `files`, `folders`), `installedOnly` (drops apps that aren't installed from a payload before planning, so an uninstalled `.desktop` plans `none`), `planDrop(payload, over)` → `pin` | `open` | `stack` | `trash` | `none`, `addStacks` (dedupes through `~` and trailing slashes). `controller.ts`: a `Gtk.DropTarget` on the strip (COPY, `preload`, gtypes `Gdk.FileList` + string, its own `accept`: Files' drags offer MOVE only, so the default accept refuses them) plus a `Gtk.DropTargetAsync` for `APP_MIME` (a GType deserializer can't be written from GJS, so `dragRead.ts` `readDropText` reads the drop by hand; enter/motion/leave/drop feed the same `dropMove`/`dropEnd`/`dropped`); `dropMove` (enter/motion/`notify::value`: `readPayload`, `overAt`, `planDrop`; `targetOf` → `fx.aim` for the feedback (`dock.dropfx`), `springOn`, and for `pin` `drag.beginDrop`/`move`), `dropEnd` (leave), `dropped` (`pin` → `pinnedAfterDrop` per app, `open` → `service.launch(key, {files})`, `stack` → `addStacks`, `trash` → `trashFiles`), `centresOf` (shared with `beginDrag`), `endPlaceholder`, `onDrop` (→ `vis.hold("drag")` in `Dock.tsx`). Spring-load: resting `TIMING.spring` on an app icon with files focuses its newest non-minimized window (`focusWindow(addr, true)`), whether or not the app takes files. `drag.ts`: `DockDrag` kind `"drop"` (`beginDrop`, `endDrop`; placeholder slot only, no ghost). `service.ts`: `acceptsFiles` (`supports_files`/`supports_uris`), `isInstalled`. `dropModel.ts` also holds `appDrop` (`n`: how many app drops the dock took; `takeAppDrop`/`dropTaken`; the launcher stores `n` at drag begin and compares at drag end; kept out of `service.ts` so the launcher never loads the dock service). `visibility.ts`: `Gtk.DropControllerMotion` on the dock window drives `inDock` (a drag sends no pointer motion).
- **Launcher:** `widget/common/fileDrag.ts` `attachDrag` (app content `ags-app:<id>` under `APP_MIME`, not `text/plain`, so a terminal or text field takes nothing; COPY); `launcher/rows.ts` attaches it to every row (app rows have key `app:<id>.desktop`). The card hides on `begin` (which stores `appDrop.n`); on `end` it stays hidden only if `dropTaken(n)`, else it comes back (the drag's own cancel flag was inverted in the lab).

### `dock.dropfx` — what a file dragged over the dock looks like
- **Code:** `widget/dock/dropFx.ts` `DropFx` (no GTK): `aim` (the target under the drag), `drop` (let go), `step`, `grow`, `lidAt`, `labelAt`, `fallen`, `finishing`. `controller.ts`: `targetOf`, `lidArt` (the Trash as can + lid), `syncHold` (the dock stays until a dropped file is in), `build` passes `Slot.grow` to `layout()` (at least this scale, never on top of the magnification; the item keeps its centre). `DockStrip.ts` `lidded` paints `DrawIcon.lid`. `textures.ts` `hasLid`. `debug.ts`: `state.label`, `state.lid`.
- **Logic:** `widget/dock/dropFxModel.ts`: `SWELL`, `dropText` ("Move to Trash", "Open in …", "Add to Dock"), `swollen`, `labelAnchor`, `fallAt`. **Test:** `dropFxModel.test.ts`.
- **Icons:** `user-trash-can`, `user-trash-full-can`, `user-trash-lid`, drawn only by Pane (`~/Projects/pane-icons/build.py`). Without them the Trash swells like any other icon and the file shrinks into it.

### `dock.minimize` — minimize, restore, hide an app
- **Code:** windows park on `special:dockmin` (`MIN_WORKSPACE`). `widget/dock/service.ts`: `minimize`/`hideApp` (→ `park`: capture, save the record, move, then re-query, because Hyprland answers "ok" even for a window that is gone), `restore` (to `config.restoreTo`; move and focus go in one batch), `restoreNewest`, `afterQuery` (dock switched off → every window returns to its origin), `putAway` (something focused a parked window and Hyprland showed the whole workspace: waits `SURFACE_SETTLE`, restores only that window). `focusWindow` and `gatherApp` restore a parked window. An app's own minimize button arrives as the `minimized` event. `widget/dock/minimize.ts`: `minState`/`putRecord`/`dropRecord`/`syncRecords` (`$XDG_RUNTIME_DIR/ags-dock-minimized.json`; the windows are the truth, a lost file is rebuilt), `capture` (`grim -T` full-size PPM, shrunk off the main thread to `ags-dock-thumbs/<address>.png`; returns the step that makes it), `keepThumb` (from an effect that has the picture already), `moveQuietly` (`no_anim` around the move; `first`: commands of the same batch), `batchStill` (a batch whose focus does not warp the cursor), `ask` (Hyprland's socket, no process). `park` and `restore` run `dock.effect` for a single window (`service.ts` `effectFor`; `restore` opts `effect: false` for `putAway`). `textures.ts`: `setThumb`, `thumbOf` (magnified), `thumbAt` (exact resting size). `DockStrip.ts` paints picture and corner icon from `thumbRects`. **Test:** `minimizeModel.test.ts`.
- **Binds:** `SUPER+H` minimize, `SUPER+SHIFT+H` hide the app (`hypr/conf/shell.lua`).

### `dock.effect` — genie and scale minimize effects
- **Code:** `widget/dock/Effect.ts` decides the steps, `native/dockfx/` draws them. `beginEffect` (null → the window moves without one: effect `none`, animations off, dock off, no helper; a running effect is cancelled and the new move goes without), `Effect` (`cover`: minimize shows the window's capture over it and resolves once that is on screen, restore shows the dock's drawing over the tile; `pourAway` / `hide` + `pourOut`; `dress`: the dock's own drawing of the item as a texture; `thumbnail`; `finish`; `cancel` takes everything down from any point; `WATCHDOG`, `COVER_LIMIT`), `addDockSite` (called by `Dock.tsx` per dock window; starts the stage and `rehearse`s), `holdEffect`, `effectStats`. No effect for: several windows at once, a fullscreen window or monitor, a window not on screen or under a floating one, a dock that may not show (`dock hide`, focus mode, Desk), a rotated monitor.
- **Renderer:** `native/dockfx/dockfx-stage.c` (`gi://DockFx`, types in `widget/dock/gi-dockfx.d.ts`): a thread with its own Wayland connection, EGL context and layer surface `dock-fx`, so the shell's main thread cannot stall a frame. `run` (the loop; sleeps in `poll` when idle), `start_gl` (compiles and uses the shaders once), `shoot` (ext-image-copy-capture), `redrawn` (`recapture` waits up to `REDRAW_LIMIT` for the app to draw a changed size), `advance` (progress in vblanks, `SLIPS`), `render`, `draw_window` (one mesh, `GENIE_FRAG`), `close_overlay` (unmapped, but its buffers are kept), `save_thread` (thumbnail PNG). `pour.h`: the geometry (`pour_rows`, `handover`, `bezier`). `redraw.h`: `same_picture`. **Test:** `pour-test.c` (`meson test -C native/dockfx/build`). **Install:** `native/dockfx/rebuild.sh`, then restart the shell.
- **Dock side:** `controller.ts` `veil` (the thumbnail's slot stays empty while the effect draws it) and `landing` (rect and `DrawIcon` of a key at rest), `DockStrip.ts` `paintIcon` (the hand-over is drawn by the dock's own code), `Visibility.hold("effect")`.
- **Logic:** `widget/dock/genieModel.ts`: `devicePx` (Hyprland's rounding), `covered`, `opacityOf`. **Test:** `genieModel.test.ts`.
- **Hyprland:** layer rule `ags-dock-fx` (blur, `xray`, `ignore_alpha = 0.6`) and `dock-fx` in `ags-no-anim` (`hypr/conf/shell.lua`); window rule `ags-dock-unseen` (`hypr/conf/dock.lua`, tag `dock-unseen`: a restoring window is invisible until the pour reaches it; a Hyprland timer removes the tag if the shell dies); layout `lua:dockmin` (`keep_size`, same file): parked windows keep their size, so most have nothing to redraw on the way back.
- **IPC:** `dock debug effect <t>|off` (hold every effect at `t`), `dock stats` → `effect` (`stage`: intervals between frames as presented, late ones; `last`: the last run's steps in ms).

### `dock.menu` — context menu and scroll cycling
- **Code:** `widget/dock/Menu.tsx`: `DockMenu` (one `core.glass-menu` parented to a 1px anchor box in the dock's overlay; `open(key, rect, alt)` shows at once, then `refresh()` and `retitle`; `build` refills it every open (`bloomBadge` + header, window rows, app actions, Keep in Dock switch, Show All Windows (`dock.previews`), Minimize (focused window), Hide, Gather, Quit); `place` uses `menuPoint` (`menuModel.ts`, **Test:** `menuModel.test.ts`) with `controller.menuExtent()` so the menu sits beyond the largest icon; rows from `service.ts` `actionsOf`/`launchAction`/`gatherApp`/`closeApp`/`killApp`/`focusWindow`; `Keep in Dock` edits `pinned` via `update`; Alt flips `Quit` to `Force Quit` through the key controller's `modifiers`). `Dock.tsx`: creates it in the overlay's `$`, `onOpen`/`onClose` → `vis.hold("menu")` (`visibility.ts` `Visibility.hold`), `controller.freeze`, keymode ON_DEMAND/NONE; `dockMenu` (IPC). `controller.ts`: `onMenu`, `freeze` (pointer ignored and hover label hidden while open), `openMenu`, `scrolled` (EventControllerScroll → `scrollBurst` in `scrollModel.ts` (→ `scrollSteps`; the remainder resets on leave, on another icon and after `TIMING.scrollIdle`) → `cycle` → `focusWindow`; a notch burst continues from `cycling` for `TIMING.scrollIdle`). A separator or empty-dock right-click opens `Settings.tsx` `buildSettings()` (`dock.settings`). `service.ts`: `refresh`, `actionsOf`, `launchAction`, `gatherApp`. `debug.ts`: `debug menu <key>`.
- **Style:** `core.glass-menu`; `styles/_dockmenu.scss` (`popover.dock-menu-pop`, `.dock-menu`, `.dock-menu-thumb`).

### `dock.keyboard` — keyboard control
- **Code:** `widget/dock/keyboard.ts`: `DockKeyboard` (one per dock window, made in `Dock.tsx`; `enter` → `Visibility.holdKeyboard`, keymode EXCLUSIVE, the focused app selected; a `Gtk.EventControllerKey` on the window; `act`: Enter is a left click and Menu or the arrow away from the edge a right click, after the keyboard is handed back; `leave(keepShape)` is the only way out: keymode NONE, hold released, catcher unmapped). It leaves on Escape, Enter, a click on the dock or on the `dock-catch` window, the pointer leaving after it took the selection over, `notify::is-active` going false, a workspace switch, another window taking focus, an empty item list, a menu, drag or sticky preview opening, `Visibility.onBlocked` (`canFocus`: Desk, edit or focus mode, real fullscreen (`WindowInfo.covering`), `dock hide`) and dispose. `keyboardModel.ts` (pure; test `keyboardModel.test.ts`): `keyCommand`, `move`, `reselect`, `typed`, `jump`, `nthApp`; pause `TIMING.typeahead`.
- **Selection:** `controller.ts` `select`/`keepSelected`/`selectable`: `kbd.at` ramps over `MOTION.fast` to the item's resting centre and `build` uses it as the pointer for magnification and the name label (hover and previews stay quiet); real motion (`realMotion`; entering alone does not count) takes over and the hovered item becomes the selection. With magnification off, `DockFrame.plate` is painted by `DockStrip.ts` (`.dock-c-plate`, `$menu-select`).
- **IPC:** `dock focus` (again: leaves), `dock activate <n>` (`Dock.tsx` `dockFocus`, `dockActivate`). Binds Super+Shift+D, Super+Alt+D (`dock hiding`) and the `ags-dock-catch` layer rule (`order = 1`: under the dock) in `ext.hypr.shell`.

### `dock.spaces` — assign to workspace, open at login
- **Code:** `widget/dock/Menu.tsx` `workspaceRows` (two rows of `bloomPills`, None and 1 to 9; 10 is the Desk) and the "Open at Login" switch in `build`. `assignModel.ts` (pure; test `assignModel.test.ts`): `ASSIGNABLE`, `classKeys`, `assignedTo`, `withAssign`, `assignTsv`, `loginTargets`. `service.ts`: `saveAssign` (writes `~/.local/state/ags/dock-assign.tsv` on each change), `classesOf`, `openLoginItems` (once per session: marker `$XDG_RUNTIME_DIR/ags-dock-login`; skips running and uninstalled apps).
- **Hyprland:** `~/.config/hypr/conf/dock.lua` (`parse`; a `window.open` handler moves the window with `follow = false`, not one opened on the Desk, nor one that opens beside a window of the same app (`in_use`)), test `lua conf/dock.test.lua`; required by `hyprland.lua` and `scripts/dock-lab/lab.lua`.

### `dock.stacks` — folder stacks
- **Code:** `widget/dock/Menu.tsx`: `DockMenu.openStack(path, rect)` shows a stack's files in the dock menu's own popover (no second GL context), waiting at most `STACK_WAIT` for the folder; `buildStack` is its right-click menu (view, sort, Open in Files, Remove from Dock → `config.stacks`). `widget/dock/Stack.tsx`: `StackPage` (`load`, `draw`, `watch`: a `Gio.FileMonitor` only while open; redraws only when the files shown change), `read` (async, hidden files skipped, at most `CAP`), `picture`/`shrink` (the file's own thumbnail, else decoded at display size, `JOBS` at a time, last `KEPT` kept), `cell`/`face`; at most `FILES_H` tall, the rest scrolls. Files drag out through `core.filedrag`; the dock is held by `vis.hold("stack-drag")`. `controller.ts` `onStack`/`openStack`; `ags request dock debug stack <path>`. `view: "fan"` is accepted by the config but shows as a grid (not built yet).
- **Keys:** `menuSelection.ts` (`core.glass-menu`) takes Left/Right as well when the rows sit in a `Gtk.Grid`.
- **Logic:** `widget/dock/stackModel.ts`: `pick`, `countText`, `stackAt`, `patchStack`, `removeStack`. **Test:** `stackModel.test.ts`.
- **Style:** `styles/_dockstack.scss` (`.dock-stack-head`, `.dock-stack-title`, `.dock-stack-list`, `.dock-stack-cell`, `.dock-stack-picture`, `.dock-stack-note`).

### `dock.trash` — Trash
- **Code:** `widget/dock/trash.ts`: `trashCount` (accessor; `trash::item-count` of gvfs `trash:///`, so every disk's), `watchTrash` (called by `service.ts` `recompose` while the dock and `config.trash` are on; a directory monitor, no polling), `countTrash`, `trashFiles` (`trash_async` each; failures stay put and are notified), `emptyTrash` (`gio trash --empty`, only reached from the confirmation). `controller.ts`: `dropped` plan `trash`; the icon cache in `assetFor` is keyed on `full` too. `Menu.tsx`: `buildTrash`, `confirmEmpty` (Cancel sits where "Empty Trash…" was and has the focus). Click → `openTrash` (`files`).
- **Icon:** `user-trash` / `user-trash-full`, two drawings in the Pane theme (`~/Projects/pane-icons/build.py` `files`).
- **Logic:** `widget/dock/trashModel.ts`: `failureText`, `itemsText`, `emptyQuestion`. **Test:** `trashModel.test.ts`. **Style:** `.dock-menu-danger` in `styles/_dockmenu.scss`.
- **Testing:** only in `dock.lab`, after `gio trash --list` there shows nothing but your own files. The lab lives on a tmpfs, where trashing fails: link `/run/user/$UID/dl/data` to a throwaway folder on disk before `start.sh`.

### `dock.previews` — window previews and media controls
- **Code:** `widget/dock/Previews.tsx`: `DockPreviews` (cards with title, workspace, picture and close; `hover`, `show` (menu's Show All Windows and `debug previews <key>`), `dismiss`; two popovers in `shells`, `hover` without a grab and `sticky` with one, because GTK stops sending a popover the pointer once its autohide changes; `close` replaces the popover, because one that closed under the pointer gets no `enter` again; `follow`/`place` keep it on its icon through `set_pointing_to` while the magnification moves, `glideFrom` carries it to the next app; `take` captures (during the dwell, `TIMING.previewShoot`), `taken` keeps each window's last picture, shown at once and renewed after `TIMING.previewRenew`; `sync` removes the cards of closed windows), `hasPreviews` (running apps and minimized windows, config `previews`), `mediaRow` (MPRIS player matched through `service.ts` `appKeyOf`). `capture.ts`: `shoot` (`grim -T`, started by one kept `sh` helper because spawning from the shell blocks a frame), `decode` (async, deletes the file), shared with `minimize.ts`; files live a moment in `$XDG_RUNTIME_DIR/ags-dock-previews/`. `controller.ts`: `onHover`, `onHoverEnd`, `onFollow`, `preview` (no name label meanwhile, and the dock keeps its shape while the pointer is in the previews; `catchUp` glides when it comes back elsewhere), `rectOf`. `Dock.tsx`: creates it, `vis.hold("previews")`, `dockPreviews` (IPC). `service.ts`: `closeWindow`.
- **Logic:** `widget/dock/previewModel.ts`: `step` (open, switch, close reducer; delays `TIMING.preview*`), `arrange`, `cardSize`, `cover`. **Test:** `previewModel.test.ts`.
- **Style:** `styles/_dockpreviews.scss` (`.dock-previews`, `.dock-preview*`); `CARD`/`PANEL` in `Previews.tsx` hold its padding.

### `dock.settings` — dock settings popover
- **Code:** `widget/dock/Settings.tsx`: `buildSettings()` builds the page from `settingsModel.ts` `ROWS` (shared with `settings`, `pages/dock.ts`; Hide, Position, Icon size, Magnification switch + Amount slider, Recent apps, Window previews, Running indicators, Launch animation, Minimize into, Effect (`dock.effect`), Click focused app) as plain Gtk widgets; every row reads `config` and writes `update(patchFor(key, value))`, following `config` only while mapped. Sliders are `commitScale` (`widget/common/commitScale.ts`, shared with `settings`): they commit on release (a capture-phase `Gtk.EventControllerLegacy` sees the button release; a click gesture never does, the range claims the sequence), after `COMMIT_IDLE` for key-driven changes, and on unmap; the Amount slider is insensitive while `magnify` is off. Shown by `Menu.tsx` `build(null)`; `ags request dock debug menu settings` opens it. Position and Hide changes recreate the dock window (and close the popover).
- **Style:** `styles/_docksettings.scss` (`.dock-settings`, `.dock-set-row`, `.dock-set-label`, `.dock-set-val`); head, pills, switch rows and sliders are the Bloom kit's (`core.bloom`), tone slate.

### `dock.visibility` — hide modes, edge trigger, shell integration
- **Code:** `widget/dock/visibility.ts`: `Visibility` (owns `HideState` and the one timer; `refresh` runs `step`/`fire` from `hideModel.ts` on every input change and sets the dock window's `visible`; `hold(reason, on)`; `show`/`hide`; inputs: `coverage`, `config`, `editing` from `desktop/state` (→ `blocked`), the dock window's and the 2px `dock-edge` trigger window's `EventControllerMotion` (plus `Gtk.DropControllerMotion` on the trigger; its `leave` is evaluated in an idle so the dock's `enter` wins)), `dockInset` (accessor read by `Osd.tsx` and `ShotMenu.tsx` as `marginBottom`), `visibilityRequest` (IPC `show`/`hide`/`toggle`/`hiding`, applied to every dock window); `addVisibility` registers one per dock window (Dock.tsx holds its own `Visibility` for its menu and drags); `dockInset` is the max over the windows. `overlapModel.ts`: `coverageOf`, `overlapped`, `intersects` (test: `overlapModel.test.ts`). `service.ts`: `coverage` accessor (per monitor name: window rects of the visible workspaces plus a shown special one, and whether one is fullscreen; second query `j/monitors` after `j/clients`, skipped in "always"). `controller.ts`: `restBody` (global rect), `restSize`, `reset`. `Dock.tsx` creates the trigger window `dock-edge` (not in "always") and the `Visibility`. `Workspaces.tsx`: the scratchpad ring looks only at `special:magic`.

### `dock.store` — config store and IPC
- **Code:** `widget/dock/store.ts` (`config` accessor, `update(patch)` normalizes and saves debounced 300ms atomic; an unreadable `dock.json` is moved to `dock.json.bak`; first run pins `yazi-files` plus the top launcher-frecency apps, written at once). `widget/dock/debug.ts` (`dockRequest`: `show`/`hide`/`toggle`/`hiding` (→ `visibilityRequest`), `minimize`/`hide-app` (focused window, its app), `restore` (newest), `focus`, `activate <n>` (`dock.keyboard`), `state` (items carry `presence`; items still leaving appear with kind `leaving`), `stats`, `debug pointer <x> <y>|off`, `debug effect <t>|off` (`dock.effect`), `config get`, `config set <key> <json>`), routed from `app.ts` (`ags request dock …`).
- **Hyprland:** layer rules `ags-dock-<edge>`, `ags-dock-blur`, `ags-dock-xray`, `ags-dock-fx` and `dock-fx` in `ags-no-anim`, in `hypr/conf/shell.lua`.

### `settings` — the Settings app
- **Code:** `widget/settings/Settings.tsx`: `toggleSettings` (IPC `toggle-settings`, Super+comma: opens, focuses when open behind something, closes when focused), `build` (an ordinary `Gtk.Window`, class `ags-settings` set on `map`; built on the first open, then only hidden; pages built when first shown), `Column` (keeps the rows' width). `pages.ts`: `PAGES` in sidebar order; each page is `pages/<id>.ts` (`wifi`, `bluetooth`, `sound`, `display`, `appearance`, `notifications`, `dock`, `power`, `focus`, `trackpad`, `about`: the computer, parsed by `aboutModel.ts`). `types.ts`: `Row` (`switch`/`segment`/`slider`/`stepper`/`info`/`go`/`list`, optional `hint`, `needs`, `visible`) and `Page` (`head` a widget over the rows, About's mark and name; `refresh` just after the window opens, `onShow`/`onHide` for scans). `rows.ts`: `buildRow`, `buildGroup`, `listItem` (updates in place, password field from `ask`); rows follow their state only while mapped (`follow` in `bloom.ts`), sliders are `commitScale`. `open.ts`: `openSettings(id?)`, how the bar and Control Center open a page without an import circle (`ags request toggle-settings <id>` does the same). Name and icon come from `~/.local/share/applications/ags-settings.desktop` (not in git). The Dock page writes through `dock.store` `update`; `dock.settings` shows the same options.
- **Pure:** `settingsModel.ts` `search`, `aboutModel.ts`. **Test:** `settingsModel.test.ts`, `aboutModel.test.ts`.
- **Style:** `styles/_settings.scss` (`window.Settings`, `.set-*`), tokens `$app-*`. Spec: `~/Projects/shell-layout-prototype` (`settings.js`, `#set`). The background is see-through (`$app-bg`) over Hyprland's blur, so text stays crisp; the window rule `ags-settings` skips the global opacity and the animation in `ext.hypr.shell`.
- **Speed:** `bench.ts` `settingsBench` (`ags request settings-bench`, in `dock.lab` only).

---

## 11. External integration (`ext.hypr.*`, `~/.config/hypr/`, outside this repo folder)

`hyprland.lua` is only `require("conf.<name>")` lines; each module is `~/.config/hypr/conf/<name>.lua` (Hyprland puts `~/.config/hypr/?.lua` on `package.path`). Apply with `hyprctl reload`, check `hyprctl configerrors`. A new module needs a `require` line in `hyprland.lua`.

### `ext.hypr.shell` — AGS keybinds & layer rules
- **Code:** `conf/shell.lua`. `ags(cmd)` helper → `ags request <cmd>`.
- **Keybinds → IPC:** Super+Space launcher · Super+. launcher in emoji mode (`toggle-launcher :`) · Super+Shift+F launcher in files mode (`toggle-files`) · Super+Shift+V in clipboard mode (`toggle-clipboard`) · Super+W wallpapers · Super+G widgets · Super+F focus mode (`toggle-focus`) · Super+H / Super+Shift+H minimize / hide app into the dock · Super+Shift+D `dock focus` · Super+Alt+D `dock hiding` · Print → `toggle-shotmenu` (screenshot session) / Shift+Print `screenshot-full` · Super+Shift+R restart AGS · brightness keys → `brightnessctl` + `osd-brightness`.
- **Layer rules:** `ags-no-anim` (`shot`, so it vanishes before grim captures; `fontbench`; `dock-fx`; `launcher` and `launcher-away`: it opens in one frame; `river`: it arrives and leaves by itself) · `ags-dock-catch` (`order = 1`: below the other top layers) · `ags-dock-fx` (the minimize effect: blur, `xray`, `ignore_alpha = 0.6`) · `ags-shotmenu-top` (`order = -1`: toolbar above the `shot` overlay) · `ags-sheets` (`slide top`: `wallpapers`) · `ags-risers` (`slide bottom`: `osd|shotmenu`) · `ags-shotmenu-blur` (the toolbar's card, not its shadow) · `ags-blur` for `desktop|launcher|wallpapers|toasts|osd|shotpreview` (never the live-glass `bar`: blur outlines its edge pixels at fractional scales) · `bar-blur-popups` (popup blur, `ignore_alpha = 0.1`) for `bar|bar-material|desktop`, `ags-desktop-xray` for `desktop` only (the bar's glass popups must blur windows). **A new layer window needs its namespace added to `ags-blur`** (and to `ags-sheets`/`ags-risers` if it slides).
- **Pairs with:** `core.app` (one `if` per IPC command), `core.motion` (Hyprland fades and slides layers, AGS moves the rest).

### `ext.hypr.binds` — window, workspace & media binds
- **Code:** `conf/binds.lua`. Apps & session (Super+Q kitty, Super+E Files (Yazi), Super+L lock, Super+T slate, Super+M the power page (log out)) · window state: Super+C/P/J close/pseudo/togglesplit.
- Super+V toggles float. A newly floating window gets the size and spot remembered for its class (or the clear spot nearest it at that size); otherwise it goes in free space beside the other floats on its workspace: 75%, shrinking to 60%/45%/33% of the usable area (monitor minus `reserved` and `gaps_out`), else 33% at the least-overlap spot; existing floats never move. Placement is pure logic in `conf/float_place.lua` (`place(area, others, ratios, gap)`, `restore(area, others, saved, gap)`), tested by `lua conf/float_place.test.lua` from `~/.config/hypr`. Monitor size is in pixels, window size/position logical, so it divides by `scale`.
- Floats stay below the menu bar: `conf/float_top.lua` (`corrected`, global `keep_below_bar`) moves a float whose top is under the bar's zone, on mouse release, on open and on starting to float. A drag has no event, so it can pass under the bar until the button goes up. Test: `lua conf/float_top.test.lua`.
- Float memory: `~/.local/state/hypr-float-memory.tsv`, one `class<TAB>x y w h float|tiled` line per class, the rect in fractions of the usable area (`conf/float_memory.lua`, `lua conf/float_memory.test.lua`). Hyprland has no move/resize event, so a float is saved on Super+V to tile, on focus loss and on close, and only if it changed from how Super+V left it. Only windows tagged `float-memory` by Super+V count: dialogs float on their own and share their app's class. The tag is on the window because `hyprctl reload` wipes Lua state. The `float|tiled` flag is the state of the last window of the class to close (`remember_state`; untagged floats don't count). A `window.open` handler floats a tiled-opening window of a `float` class and places it with `settle`, shared with Super+V; windows that open floating on their own are left alone.
- A window that opens while a shell layer has the keyboard (launcher, menu, sheet, note) gets it when the layer lets go: `conf/new_focus.lua` (`held`, `verdict`), required by `hyprland.lua` and the dock lab. Test: `lua conf/new_focus.test.lua`.
- Focus Super+arrows · Super+Ctrl+arrows resize the active window by `step` (40px, repeating) · Super+LMB/RMB drag move/resize.
- Workspaces (Super+[0-9] / Super+Shift+[0-9], Super+scroll) · scratchpad `special:magic` (a ring among the pips).
- Media keys (`wpctl`, `playerctl`); the volume OSD comes from `osd` watching WirePlumber, not from these binds.

### `ext.hypr.desk` — the Desk
- **Code:** `conf/desk.lua` — workspace 10, labelled `desk`. `toggle` (Super+D: there and back, no slide), own layout `lua:desk` (PDF 60% left, the rest right, over the bar's strip), `open_reader` (the PDF last open, else the last one in recent files), `open_web`, `keep_only` (one PDF at a time). Super+O opens the launcher's PDF mode.
- `conf/desk_recent.lua` — `last_pdf` from `recently-used.xbel` (`lua conf/desk_recent.test.lua`).
- **Gotcha:** a window closing just as another opens can crash the shell inside AstalHyprland; `keep_only` waits 1 s.

### `ext.hypr.look` — general, decoration, layouts, animations
- **Code:** `conf/look.lua` — gaps 6/12, border 0, `resize_on_border` + 15px `extend_border_grab_area` (edges are grabbed in the gap), rounding 10, opacity 0.9/0.8, shadow, blur, `screen_shader` (grayscale, see `cc.theme`), dwindle/master/scrolling, direct scanout, misc.
- `conf/animations.lua` — registers the curves from the generated `conf/motion.lua` (`npm run motion` in `~/.config/ags`; never edit it), then per-leaf animations with `speed = ms / 100`: windows `slide bottom`, workspaces `slide`, layers and popups fade at `enter`/`exit` (layers that slide say so in `ext.hypr.shell`).
- `conf/float_blur.lua` — a floating window alone on its workspace reads the cached blur (tag `alone`, rule `float-alone-blur`: `xray`), about a tenth of the GPU time of the live blur. Another window there, or any pinned one, brings the live blur back at once; the cache returns `SETTLE` ms after company leaves. Pure `alone`, `tagged`; test `lua conf/float_blur.test.lua`. Required by `hyprland.lua` and `scripts/dock-lab/lab.lua`.

### `ext.hypr.session` — monitors, env, autostart, input, window rules
- `conf/monitors.lua` — `eDP-1` at scale 1.5.
- `conf/env.lua` — Qt/cursor vars; `GDK_WAYLAND_DISABLE=ext_background_effect_manager_v1` (GTK 4.24 blur fix; D-Bus-activated apps get it from `~/.config/environment.d/50-gtk-blur.conf`). Also `FREETYPE_PROPERTIES` (stem darkening for crisp fonts).
- `conf/autostart.lua` — `hyprland.start`: `scripts/ags-run.sh` (the `~/.local/bin/ags` wrapper also sets `GDK_WAYLAND_DISABLE`), cursor, `hypridle`, nm-applet, cliphist watchers (feed `clipboard`), `wallpaper-init.sh`.
- `conf/input.lua` — keyboard, touchpad, 3-finger workspace swipe.
- `conf/rules.lua` — window rules: suppress maximize, XWayland drag fix, float+center pavucontrol/blueman/nm-connection-editor, `hyprland-run` placement, `kitty-glass` (kitty skips the global opacity), per-app touchpad scroll factors.
- `hypridle.conf` — dim 150s, lock 300s, suspend 600s; `lock_cmd` is `lock.screen`; `inhibit_sleep = 3` holds sleep until the session is locked (the default only does so for hyprlock). `svc.caffeine` swaps it for `hypridle-awake.conf`.
- `hyprlock.conf` — **generated by matugen**; edit `~/.config/matugen/templates/hyprlock.conf`.

### `ext.hypr.scripts`
- `scripts/theme-apply.sh [image]` — matugen (mode/index from `~/.cache/theme_mode`, `theme_idx`) + gsettings GTK/icon theme. Called by `cc.theme` and `wallpaper-set.sh`.
- `scripts/wallpaper-set.sh IMAGE` — starts `awww-daemon` if needed, writes `~/.cache/last_wall`, grow transition, then `theme-apply.sh` and `lock.sddm`'s `wallpaper.sh`. Called by `wallpapers`.
- `scripts/wallpaper-init.sh` — autostart: restore `last_wall` with no transition.
- `scripts/ags-run.sh` — runs `ags run` and restarts it after a crash; a clean `ags quit` ends the loop. Used by autostart and Super+Shift+R.
- `scripts/fontbench/fontbench.py [--hold [s]] [--only A,D]` — font-rendering A/B bench: one GTK4 layer-shell card per `configs.json` entry (own env / fontconfig / GtkSettings), grim + crispness score → `~/Pictures/fontbench/<ts>/` (`sheet.png` 1:1, `zoom.png` 6×, `report.txt`). Namespace `fontbench` is no-anim in `ext.hypr.shell`.
- `~/.config/matugen/templates/ags-colors.scss` → generates `colors.scss`.

## 12. State & cache files written by the shell

| Path | Owner |
|---|---|
| `~/.local/state/ags/desktop.json` (+ `.bak`) | `desktop.store` |
| `~/.local/state/ags/dock.json` (+ `.bak`) | `dock.store` |
| `~/.local/state/ags/settings.json`, `hypridle.conf` | `svc.prefs` |
| `~/.local/state/ags/apps.lua-data` | `svc.adopt` (read by `hypr/conf/apps.lua`) |
| `~/.local/share/pomodoro/data.json` | `svc.pomodoro` |
| `~/.local/share/ags/timers.json` | `svc.timer` |
| `~/.local/share/recently-used.xbel` (via `Gtk.RecentManager`; opening a file adds it) | `launcher` files mode |
| `~/.cache/theme_mode`, `theme_idx`, `last_wall` | `cc.theme` (read by `desktop.gallery` for the Goal sample) |
| `~/.cache/grayscale` | `cc.theme` (read by `ext.hypr.look`) |
| `~/.cache/ags-launcher.json`, `ags-launcher-recall.json` | `launcher` (use counts; picks per query) |
| `~/.cache/ags-pdf/` | `launcher` previews (first pages, dropped after a month) |
| `~/.cache/ags-glass/` | `bar.glass` wallpaper backdrop |
| `~/.local/state/hypr-float-memory.tsv` | `ext.hypr.binds` |
| `~/.local/state/ags/dock-assign.tsv` | `dock.spaces` (read by `hypr/conf/dock.lua`) |
| `~/.cache/ags-files.txt` | `files` |
| `~/.cache/ags-clip/` | `clipboard` |
| `~/.cache/ags-wp/` | `wallpapers` |
| `~/Pictures/Screenshots/`, `~/Videos/Recordings/` | `shot.capture`, `svc.recorder` |

## 13. Reference docs (not code)

- `DESIGN.md` — design system & rules.
- `PRINCIPLES.md` — the why behind the design, and the user's rulings.
- `docs/superpowers/plans/2026-12-12-dock/` — dock plan (local only, gitignored; T13 onwards is open).
- `native/glass/HANDOFF.md` — glass build, verification and rollout.
