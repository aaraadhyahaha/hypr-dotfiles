# HANDOFF: Liquid Glass for the AGS bar (native helper `Glass`)

## Phase & goal
Goal: a GPU Liquid Glass surface on the AGS bar that refracts the **wallpaper**. A Wayland client can't read other windows' pixels, so glass is only used on surfaces that never sit over other windows (the bar, which has an exclusive zone).

Approach chosen by the user, option (b): a small C helper `Glass` (GObject Introspection typelib) that AGS imports as `gi://Glass`. JS only sends uniforms per frame; the shader does all the work.

**Bar phase: DONE (2026-11-23).** Now in progress: the **Glass rollout** below (batches A–F, steps 1–17, done; next is batch G). The user reviewed the highlights sheet and recording and approved the glass as it is. `GLASS.enabled = true` is now the committed default (commit `2e5e050`, "Liquid Glass on by default"), with the preset `bold-rim`. The final check passed after that commit: identity gives `mismatched 0` on both comparisons, and `npm test` passes 234/234. Nothing is in progress. Everything below is reference for future tuning or bug fixes.

## Glass rollout (started 2026-11-23): every surface gets the glass look

**State:** batches A (steps 1–4), B (steps 5–10), C (step 11) and D (step 12) are **done** (2026-11-23), F (step 17) is done (2026-11-24) and E (steps 13–16) is done (2026-11-25), plus the cross-surface fixes below. Next is batch G = 18–20 (incl. one shared wallpaper texture across full surfaces); step 21 (tooltips) is skipped. Sheets: `~/.cache/ags-glass/glass-rollout-A.png`, `glass-rollout-B.png`, `glass-rollout-C.png`, `glass-rollout-fixes.png` (date menu + power: glass off | before | after, over the wallpaper and an opaque white window) and `glass-rollout-D.png` (CC + Wi-Fi page: off/on over the wallpaper, off/on over a white window), `glass-rollout-E.png` (launcher, files, clipboard, wallpaper picker: off/on over the wallpaper, off/on over a white window; light theme) (rows = element; columns = glass off/on over the desktop (workspace 9: wallpaper plus desktop cards), off/on over a window, native px). The glass-off fallback was launch-tested in both batches: the old material renders unchanged. (Superseded: regular panels no longer read darker; see "Fixes after batch C".) `surfaces` lists only mapped surfaces (so a removed toast isn't retained).
- **Fixes after batch C (commit `7b99068`), apply to every surface:**
  - **Dimming = the old fill.** `regularGlass` now matches the old glass-off fill (`$glass-panel`, read from `.glass-fill` via a probe) over every backdrop. The fill is no longer a fixed worst case. **GTK and Hyprland blend sRGB-encoded values**, so the match is in encoded space: (V(1-t)+t)(1-d) = V(1-a) + v·a gives t 0.167 and d 0.544 on the dark theme. (A linear-light match was 2× too dark over dark backdrops: 18 vs 36 luma.) Measured body luma, glass off vs on: date menu over white 105 vs 99, over the wallpaper 36 vs 35; power 106 vs 103 and 47 vs 46; CC 106 vs 106 and 35 vs 40. `GLASS.surface.tint` is gone.
  - **Contrast over a pure white window** (panel 116 luma): white ink (titles, headings) 4.67:1; date-menu notification body now at full ink, 4.67 on the panel and about 3.85 on a card platter; muted 0.7 text 3.19; faint 0.5 text 2.39; "Clear" (`$primary`) 2.75. The old glass-off design: `$text` 3.60. Holding 4.5 for the muted text would need a heavier panel than the old design.
  - **Platters** (`glass-area.c`: `hb[j].w` = 1, `set_highlight_platter`; `GlassSurface platters={{ class: "ink" | "accent" | { tint, radius } }}`): static nested glass with the highlight look (tint, lift, edge shade, rim), drawn **under** the state highlights (`hl_nearest` skips them, so the full/refract path is unchanged; identity 0 px). An ink platter whose widget has `.on` turns accent. Alphas: `GLASS.surface.platter` 0.075, `platterAccent` 0.95. Rects are clipped to the enclosing ScrolledWindow. A widget can be a platter and an item (tile). `.glass-solid` opts a control out of highlights and the generic hover clear (switches, the CC play button).
  - **MAX_HL 8 → 24** (`u_hr/u_ha/u_hb[24]`); past 24, states win over platters. The CC uses 17.
  - **Rim on big panels:** param `rim-grow` (index 29, `GLASS.surface.rimGrow` 1.2, surfaces only): the rim widens up to 2.2× and the lit floor rises as the short side goes from 60 to 360 logical px. Pills and OSD stay thin.
  - **Accent text** keeps its colour past the surface ink (date menu "Clear" → `$primary`). `label.hl-ink-*` selectors were added so a label that is itself on an accent platter (today) takes its hl-ink.
  - Captures: scratch scripts (cap.sh / capcc.sh pattern): ws 9, `bar-debug popup <class> on|bounds`, grim with logical geometry, and a white window via `kitty --class glasswhite -o background=#ffffff -o background_opacity=1` (the user's kitty is 0.8 opaque: not white!). **Don't `pkill -f` a string your own command line contains** (it killed the tool shell twice). Before/after used a git worktree of HEAD run with `ags run -d <worktree>/ags` (link `node_modules`, `@girs`, `colors.scss`).
- **Batch E notes (2026-11-25, steps 13–16):** all four wrap their card inside its Motion with `GlassSurface mode="regular" snapIn` and keep the default fill probe (`$glass-panel`). The wallpaper picker's old solid `panel` stays for glass-off; under glass it matches the shell's panel fill like the others (matching an opaque fill would hide the glass). **List rows** are `Gtk.Box`es, so a new class `glass-item` makes the scan collect them (`glass.ts` › `scan`). They're **selection-only** (no hover or press droplet), because hovering a row selects it, so the selection droplet is the hover too. `setSel` adds `.selected` next to `.sel`. Platters only where the old design grouped content: the launcher's preview pane (`LAUNCHER_PLATTERS`, r8). Icon tiles keep their hairline but lose their card fill, the mode tab becomes accent text with no chip, quick-action symbols stay `$primary`, and the selected row's key hints show at 0.5. Wallpaper picker: FlowBoxChild items; focus → `select_child` (`notify::focus-widget`), so the droplet follows the arrow keys; hover is a second droplet (the old hover border); `.current` keeps its `$outline`; thumbnails sit above the glass, untinted. **glass.ts changes (surfaces only; the bar path and refraction are unchanged, so identity wasn't rerun):** (1) `queueHighlights` on a surface requests a frame-clock LAYOUT phase instead of a HIGH_IDLE refresh, and `layout()` refreshes highlights in the same frame after GTK allocates. The idle ran before the reallocation, so a selection that also scrolls the list read stale bounds. (2) `scanLater` on a surface refreshes directly (queueing would ask for another layout → scan → layout, every frame). (3) `refreshHighlights` rescans synchronously when an item has left the tree (a search re-render replaces every row), so the droplet doesn't fade for a frame. Checks: a burst of grim frames across a Down that scrolls the launcher shows the droplet already on the new row in the next captured frame. A key sent the instant the layer maps lands in full (`firefox`, 3/3); keys sent before the map (the request returns ~30 ms earlier) have no surface to go to, with or without glass. Body luma, off vs on (light theme): 206/204 over the wallpaper, 229/226 over white; the edges are darker by the rim/edge shade on big panels, as designed. **Perf** (`GDK_DEBUG=frames`, the surface's own clock; parser in the session scratchpad): 1–3 glass renders per open, JS under 1 ms a frame. Files, clipboard and wallpapers hold 16.7 through the open (0–1 slow frames, same as off). Launcher: the open motion holds 16.7, but its final frame (#15/16, when the launcher's own `settle` timer spawns the quick-action probes at `MOTION.enter`) is 31–36 ms in 5/8 opens with glass vs 2/8 without. Not fixed (would mean moving `settle` later). Measurements in a busy minute read 33–50 ms for **both** on and off; compare back to back. Caution: `kill $(pgrep -f '<pattern>')` killed the tool shell again (the pattern was in its own command line); use `pgrep -x gjs`.
- **Batch F notes (2026-11-24, step 17):** the dim moved from `window.Overview` onto `.content` (the content root), so the wrapper clears it; `window.Overview .glass-fill` is set to the old dim `rgba($surface, 0.55)`, so `regularGlass` matches it. Measured empty-area luma, off vs on: wallpaper 24.1/24.3 and 37.7/37.6, over Papers 35.3/35.2 and 100.0/97.8. Platters (`OVERVIEW_PLATTERS`): `ws` (r12) and `win` (r16, the frame around each preview). The keyboard/hover selection adds `.selected` to the workspace card or to the window's `win-body`, so one ink droplet slides between both rows. `win-body` gets 4 px padding, so the droplet frames the thumbnail. Previews are content above the glass: no tint or dim on them. The active workspace keeps its `$primary` outline plus accent text, with no fill. `win-close` is `.glass-solid` (it keeps its `$error` hover). There is no drag-and-drop in the Overview. **Perf:** first version opened at 30 fps (33 ms frames for ~400 ms; glass off 16.7). Two causes: (1) Motion's zoom re-allocates with a transform each frame → `layout()` → `set_origin` invalidated the full-screen glass every frame. Fix: `pushOrigin()` only in full mode (regular never samples the wallpaper; the bar/full path is unchanged, so identity wasn't rerun). (2) The lens ramp re-rendered 1920×1080 every frame during Hyprland's layer fade (blur recomputed). New `snapIn` option (`GlassSurface snapIn` → `BarGlass`): lens at 1 on show and highlights appearing within `MOTION.enter` of it snap in place. After: 2 glass renders per open, steady 16.7 ms (the first 1–2 frames are long with glass off too). Droplet slides afterwards are 16.7. A key sent the instant the layer maps is handled (the ~270 ms before mapping is the existing grim pre-capture). Measured with `GDK_DEBUG=frames,dmabuf` (count "Exported GL texture"). Sheet: `~/.cache/ags-glass/glass-rollout-F.png` (off/on × wallpaper ws 9 / Papers ws 4, ws 4's window selected).
- **Batch D notes:** the CC page Stack is the content root, so one surface serves the CC and its Wi-Fi / BT / Audio pages (`.cc`/`.pnl` fills cleared). Platters (`CC_PLATTERS` in QuickSettings.tsx): `cc-card`, `cc-half` (accent when `.on`), `cc-tile`, `cc-round` (round), `pnl-app-tile`. Highlights: tile/segment `.on` (accent), hover, the selected Wi-Fi row (ink). `itemRadius` 16 = the old `$radius-lg` tiles. Solid: switches, sliders, avatar (`$on-primary` restored), play button (`.glass-solid`, `$on-fg` ink). Muted text 0.7 (subs, slider values, chevrons, artist, stat names, footer, panel sections/links). New debug: `ags request bar-debug cc-page cc|wifi|bt|audio`.
- **Batch B notes:** the bar popovers share no base component (each inlines `<popover class="qs-pop"><Motion>…`), so each panel is wrapped inside its Motion. Hyprland **does** blur them over the real content (popover over a white page vs over the desktop differ; `xray` on the bar rule doesn't reach popups). No config change needed. The surface ink paints every label, so the muted text steps back by opacity (0.7 muted / 0.5 faint) per element, and colour cues are restored past the ink: the danger row's red, the privacy kind icons, and the pomodoro phase colour (currentColor drives its rings and heatmap). Solid primary buttons (pomodoro main, toolbar Capture) keep their fill, since the generic `button:hover` clear would otherwise blank them. A **bound `class=` on the content root drops the wrapper's `glass-content`/`ink-*` classes**: the pomodoro card now toggles only its phase class. Watch for this in later steps. Captures: `ags request bar-debug popup <class> on|off|bounds` (new); the media popover needs a player (a throwaway fake MPRIS player was used).
- **Rule: no second tint under the glass.** Under `.glass-surface.live`, every translucent fill an element used to paint for the old material (panel bg, row/card fills such as `$glass-card`, `.on` fills) is turned off; keep it for the glass-off fallback. The rim and highlights define the look, not stacked darkness. Check: `ags request glass-surface hide` (new: hides the glass layer of every mapped surface; `show` restores) and grim. The interior must match the closed backdrop. Batch B check (power popover over a window, luma of an empty strip): closed 22.2, glass hidden 22.6, glass on 15.5. So **no old fill was stacked in batch B** (`qs-pop` clears `contents`, and the wrapper beats every root's `glass-panel`). The darkening is the regular glass's own dim (`GLASS.surface.tint`, `regularGlass` holds 4.5:1 against white too). Lighter regular glass would mean lowering `surface.tint` / `maxDim`: a design decision for the user, not done.
- **Rule: press squish and press light are for controls only (fixed 2026-11-24).** Bar pills, buttons, tiles, toggles, segments and rows squish. A surface never does: Control Center, date menu, popovers, OSD, toasts, screenshot UI, and later launcher, clipboard, files, overview and desktop cards. A press on an empty part of a surface changes nothing. The old bug: `watchPress` hit-tested the whole surface shape, so any click squished the panel (top edge down about 18 px, curving, content still) and a fast series wobbled. Now:
  - `BarGlass` option `pressable` defaults to `kind === "bar"`. `GlassSurface` passes `pressable={false}` by default, and the surface's press controller isn't even installed. Opt in only for a surface that is itself one control. No converted surface opts in.
  - A pressed control squishes through its own highlight. `pressedControls()` gives the innermost `:active` button, row or flowbox child: GTK sets `:active` on the whole ancestor chain, so cards, groups and the panel are excluded. `Highlight.press` is a spring with the same response and minimum tap as the pills. `squishRect` (glassModel, tested) applies the shader's ±`squish` in JS and clamps the result inside the enclosing platter (a segment in its group, inset/2 off its rim), else the surface inset. A tile's own platter squishes with it. Its press light is the existing `highlight.press` alpha. No shader change.
  - Checked with real pointer input (`vpclick`, a ~60-line wlr-virtual-pointer client in the session scratchpad: `click x y n gap hold` / `hold x y ms x2 y2`; Hyprland accepts it without uinput). Each run was 10 clicks on an empty area with 30 grim frames, diffing 22 px edge bands against the pre-click frame. Old code on the CC: up to 5,673 top-edge px changed, `causes.press` 10. Fixed: 0 edge px on the CC, the date menu and the battery popover, no press animations, and whole-frame 0 (CC: only its live CPU graphs). Holding Airplane squishes only that tile; holding the Dark segment squishes it inside its group, and the group outline doesn't move. **Don't click the Dark/Light segments in tests**: `setTheme` runs `theme-apply.sh` and restarts AGS even when the mode is unchanged. Use `hold … x2 y2` to slide off before releasing. Separate `down`/`up` invocations are separate devices, so the release is lost and `:active` sticks.
- **Rule: ask the user before** recording the mic, camera or screen, or starting fake devices or players, to trigger UI states (batch B used `pw-record` for privacy and a fake MPRIS player; don't repeat that without asking). Workspace switches for captures use the Lua dispatcher: `hyprctl dispatch "hl.dsp.focus({ workspace = 9 })"` (the plain `dispatch workspace 9` errors), and never touch Claude's workspace.
- **Batch C notes** (cards/today/Clear superseded by the fixes above): the date menu root `.datemenu-panel` is wrapped inside its Motion. The DND `.on` is an accent highlight (CSS fill cleared). The notification row cards' `$glass-card` fill is off under glass (the rule above), so rows separate by spacing. Muted text steps back by opacity 0.7 (app, body, times, nav, day names), and faint text by 0.5 (empty, group time, other-month days, disabled Clear). The **today disc stays a solid `$on-bg` fill** with `$on-fg` ink restored past the surface ink: it's a `Gtk.Label`, and the item scan (`glass.ts` › `scan`) only collects buttons/rows, so it can't be a highlight without core changes. "Clear" takes the surface ink, not `$primary`. Notification rows aren't buttons, so they get no hover droplet (only their x/action buttons do). Captured with one `notify-send -t 0` test notification, closed by id afterwards.
One element per step: wrap it, pick the mode, remove its old fill (the wrapper already clears the content root's background, border and shadow), check it live (open it, `grim` the region; no workspace switch), `npm test`, commit.

> Since 2026-12-13 the popovers (steps 5–11) are solid Bloom panels, not glass (`DESIGN.md › Bloom menus and popovers`). Their notes below are history.

**How to convert:** `<GlassSurface mode="regular">{content}</GlassSurface>` (`widget/common/GlassSurface.tsx`). The one child is the content and the shape (its bounds, `radius` default 16 = `$radius-lg`; pass `radius={999}` for capsules, `itemRadius` for row/tile highlights). Its items' hover, press, open (MenuButton), `.on` / checked toggle (accent) and selected row (`:selected` / `.selected`) states become nested glass capsules (`glass.ts` › `wantedSurface`, `glassModel` › `itemHighlight`/`surfaceHighlightRect`). The shader replaces the CSS state fills (`styles/_glasssurface.scss`). Ink: the content root gets `ink-light|dark`, and items on accent get `hl-ink-*`; muted text needs per-element rules (`surface-ink` mixin). Live surfaces: `ags request glass-surface stats`. Test window: `glass-surface demo on|off` (top layer, no keyboard).

**Modes:** *regular* = can appear over windows: same shader with `refract 0`; tint, dim, energy, press light, nested highlights, edge shade and rim are composited as premultiplied layers over Hyprland's blur (the namespace must be in `ags-blur`, `~/.config/hypr/conf/shell.lua`; bar popovers get `blur_popups` + `xray` from `bar`). The ink starts from the wallpaper under the window (`wallHint`, via the bar's backdrop) and the tint/dim hold 4.5:1 / 3:1 against black *and* white (`regularGlass`, `GLASS.surface.tint`). *Full* = only ever over the wallpaper: refracts like the bar (own Glass.Area plus backdrop, origin from `layerOrigin`).

1. ✅ **OSD** (`osd`, `widget/osd/Osd.tsx`, `_osd.scss`): regular. One panel, no items. Over windows (overlay layer).
2. ✅ **Toasts** (`toasts`, `Toasts.tsx`, `_toasts.scss`): regular. Each toast is its own surface; action buttons → highlights.
3. ✅ **Screenshot preview toast** (`shotpreview`, `Screenshot.tsx`): regular.
4. ✅ **Screenshot toolbar** (`shotmenu`, `Toolbar.tsx`, `_screenshot.scss`): regular, capsule (`radius={999}`); the mode buttons' `.on` → accent capsules. Done: groups/segments go capsule under glass; Capture keeps its solid `$on-bg` fill (the generic `button:hover` clear would otherwise blank it); a critical toast keeps its `$error` edge.
5. ✅ **Power menu** (`bar.power`, `Power.tsx` popover `.menu`): regular; rows → hover droplet.
6. ✅ **Battery popover** (`bar.battery`, `BatteryPanel.tsx`): regular.
7. ✅ **Privacy popover** (`bar.privacy`, `Privacy.tsx`): regular.
8. ✅ **System popover** (`bar.sysmini`, `SysPanel.tsx`): regular.
9. ✅ **Pomodoro popover** (`bar.pomodoro`, `PomodoroPill.tsx`): regular; capsule tiles (`itemRadius` 999), heatmap untouched.
10. ✅ **Media popover** (`bar.media`, `Media.tsx` `qs-pop`): regular; the album art stays opaque content.
11. ✅ **Date menu** (`bar.datemenu`, notification center + calendar): regular. DND `.on` → accent highlight; notification cards and the today disc are platters (since the fixes after C).
12. ✅ **Control Center** (`cc.*`, `QuickSettings.tsx`, `_quicksettings.scss`): regular. Many `.on` tiles: if more than 8 highlights show, raise `MAX_HL` (`glass-area.c`, 8 → 16, and the `u_hr/u_ha/u_hb[8]` arrays). Sub-panels (wifi/bt lists) are the same surface.
13. ✅ **Clipboard** (`clipboard`): regular; the selected row is the travelling droplet.
14. ✅ **Files** (`files`): regular; same as clipboard.
15. ✅ **Launcher** (`launcher`, `Launcher.tsx`, `_launcher.scss`): regular; the search field stays a field; the selected result is the droplet.
16. ✅ **Wallpaper picker** (`wallpapers`): regular; thumbnails stay opaque. See "Batch E notes".
17. ✅ **Overview** (`overview.*`, `Overview.tsx`, `_overview.scss`): regular, `radius={0}`, full screen. See "Batch F notes".
18. **Desktop widget cards** (`desktop.frame`, `.dw-card`): **full**: bottom layer, only ever over the wallpaper. In edit mode the window moves to the TOP layer over windows → pass `mode={editing.as(on => on ? "regular" : "full")}`. Cost: each full surface uploads the wallpaper texture (~8 MB GPU). If that adds up, share one Glass.Area per desktop window (like the bar's pills, ≤ 8 shapes) instead of one per card.
19. **Desktop popovers** (`desktop.frame.menu`, `desktop.editor`, the add menu in `Desktop.tsx`): regular. They can overlap cards, not just the wallpaper.
20. **Widget gallery sheet** (`desktop.gallery`, `.dw-gallery`): regular (edit mode, top layer).
21. **Tooltips** (~30 `tooltip*` uses): regular, optional. GTK draws them, so this needs a custom tooltip widget (`query-tooltip` + `set_custom`) holding a GlassSurface.

Not converted: tray menus (DBus menu models GTK builds itself; CSS only), the `shot` region overlay (must vanish instantly and stay unblurred).

Wrapper notes: a popover's screen position isn't known, so its ink hint reads its parent window's position (a hint only; contrast holds anyway). `reset()` on unmap means every show ramps the lens in from 0. `GLASS.enabled = false` was live-tested in batch A: GlassSurface returns the content untouched (its existing material CSS).

## Previous session (2026-11-23): what changed
- **Preset:** default is now `bold-rim`, with chroma 0.025 → **0.004** (at 8× on the stripes the blue fringe is gone at 0.004 and still faint at 0.008). Shadow is **0.03** in every preset (near-invisible).
- **New shader params** (`PARAM_NAMES` 20–27, `GLASS.shader`): `saturation` 1.3, `round-bezel` 0.9 (the bezel grows to 0.9 × radius as a shape's aspect goes toward 1, so round shapes are almost all lens; long pills keep the preset bezel), `hl-bezel` 5, `hl-thickness` 6, `hl-rim` 0.55, `hl-lift` 0.04, `energy` 0.3, `energy-rim` 0.6.
- **Highlights in the shader** (glass.ts › `// ---- highlights`, DESIGN.md › Bar): the active ws pip (an accent droplet), caffeine `.on` (an accent round lens), hover and open menu buttons (ink-coloured lenses), and the CC pill's resting well (+ energy when open). The date menu open energizes the whole clock pill. These are up to 8 capsules (`set_highlight`), clipped 1px inside the union, tinted through the refracted backdrop, each with its own lens and rim. The CSS fills are transparent under `window.Bar.liquid.glass`. Content on accent highlights gets `hl-ink-dark|light` (`highlightInk`, ≥4.5:1, raising alpha if needed). Motion: a new item means a droplet travel (`stepDroplet`: leading edge `MOTION.base`, trailing `MOTION.slide`, critically damped, thins while stretched). Appearing and leaving means growing from or gathering into the centre plus the lens ramp. Energy uses the lens ramp.
- **Energy look:** light caught in the glass: accent along the bezel, the glass's own hue across the centre (`energize()`). A flat accent fill was muddy brown over the dark silk and grey over teal.
- **Glass-off intent (captured side by side):** classic open states are only +4% over the anchors' 8% rest fill (barely visible either way). The intent is carried by the solid `$primary` caffeine tile with `$on-primary` ink and the 26px salmon active pip that stretches with `$dur-enter`. Fills are radius-sm rects nested in the radius-md body. On glass they became capsules concentric with the pill (4px inset).
- **Frame timing:** a "33 ms" was GTK stamping the first frame after an idle clock at "now". Presentation stayed 16.7, but the springs took a double step. dt is now one refresh for that interval. `glass stats` › `presented` (wp_presentation) is the real metric: **1188 frames over press/split, all 16.7 ms, 0 late**. GPU (timer queries, `GLASS_TIME=1`) is ~0.6–1 ms mean, ≤2 ms max after the switch to **analytic SDF gradients** (one union evaluation per refracted sample instead of five). `measure_quantile` uses the sRGB LUT; re-measures and the item scan run in idles, off the frame.
- **Identity:** 0 px on both comparisons on silk and stripes (identity also sets saturation 1 and hides highlights and energy).
- **Debug added:** `ags request bar-debug hover <class> on|off | caffeine on|off` (`widget/bar/barDebug.ts`, works with glass off too); `glass probe [ms]`; `stats` › `presented`, `cost`, `gpu`, `highlights`.

## Open bugs
- **Workspace switches to a browser workspace drop 1–3 frames** (droplet stalls then jumps). Cause measured: the AGS main loop is blocked 21–31 ms once per switch (`glass probe`). Our code is ≤3 ms a frame (`stats` › `cost`). While Hyprland animates the slide, a socket request takes 10–22 ms (4 ms idle), and AstalHyprland syncs synchronously on workspace/focus events. Switching between two empty workspaces drops 0. Not glass-specific (it also hitches the classic pip's CSS transition). The fix is outside this task: track focus/workspaces from Hyprland's event socket asynchronously instead of AstalHyprland's sync (Workspaces.tsx, WindowTitle.tsx, desktop/state.ts, Overview.tsx subscribe), or ask upstream. Also, `WindowTitle` rebuilds its subtree via `<With>` on each focus change.
- Seen once, not chased: a faint vertical seam at the clock pill's inner bezel mid-press on the silk.

## Remaining (optional, nothing required)
- The user approved the values as they are. If they want to tune further, these are the likely knobs: the caffeine lens reads dustier than the classic tile (`highlight.on` 0.86, `hl-lift`); droplet size (`pipGrow` 2 → 30×12 vs the classic 26×8 pip); energy strength (`energy`, `energy-rim`); saturation 1.2–1.5. Iterate live with `ags request glass param <name> <v>`. `GLASS.highlight` alphas need a restart.
- Hover/press on real pointer input: scripts can click now (`vpclick`, see the press rule under Glass rollout). Hover slides between buttons, and press adds `highlight.press` and squishes only the control.
- Async Hyprland tracking (open bug 1); crossfade old → new backdrop; popups stay on the regular material.

## Tuning notes
- **Latest sheets:** highlights: `~/.cache/ags-glass/glass-highlights.png` (rows = 5 states × silk/beach, columns = glass off | new glass, 2× crops), recording `glass-highlights.mp4` (+ `.gif`: two workspace switches, CC open/close, date menu open/close). Made with `tests/live/capture-highlights.sh OUTDIR TAG` per wallpaper/mode (glass off needs `enabled: false` + restart), labelled/appended with `magick`. Older presets sheet: `~/.cache/ags-glass/glass-presets.png` (7120×1130, made 2026-11-23). Rows are presets; columns are the real wallpaper (dark_silk_fold), the light photo `~/Pictures/Wallpapers/aerial_beach.jpg` and the stripes test wallpaper, each bar at native 1920×60. The last two columns are 4× rim crops: the stripes with busy-frost off (left cap of the start pill), and the beach clock pill. Recapture with `tests/live/capture-presets.sh OUTDIR`. That script sets wallpapers with `awww img --transition-type none`, so matugen doesn't re-theme or restart AGS. It only captures; the sheet was assembled with `magick` by hand (label column, +append per row, -append rows).
- **Presets** (`PRESETS` in `widget/bar/glass/config.ts`; each overrides `GLASS.shader` and the regular tint):
  - **Clear** (bezel 9, thickness 7, specular 0.55, rim 1.0, shadow 0.08, chroma 0.01, tint base 0.04): barely there. Nearly invisible on the silk except for a thin rim line. The narrow lens squeezes the stripes into small fragments at the caps.
  - **Balanced** (default; bezel 11, thickness 10, specular 0.7, rim 1.1, shadow 0.12, edge-shade 0.05, chroma 0.015, base 0.08): a calm clear centre, a liquid bezel and a crisp 1px lit rim. On the silk it reads through the rim plus a slight lift.
  - **Frosted-light** (frost 1.2 always, base 0.16, max 0.38): a whiter, softly blurred body. On the silk the brighter glass flips the start/status pills to dark ink over the lighter purple, and some muted text (CPU %, timer) gets low-contrast there.
  - **Bold rim** (bezel 15, thickness 14, specular 1.0, rim 1.4, secondary 0.45, edge-shade 0.1; now shadow 0.03, chroma 0.004; **the default**): the most visible: a wider, stronger lens and a brighter rim. The blue fringe at chroma 0.025 is fixed (0.004).
- **Differences vs the Apple references** (`native/glass/reference/`, untracked, watermarked press shots), biggest first:
  1. **Colour** (addressed: `saturation` 1.3): Apple's glass takes on the backdrop's hue and is brighter and more saturated (luminous blue over blue). Ours is a neutral white lift. Possible fix: a saturation-boost param on the refracted backdrop.
  2. **Bezel width** (addressed for round shapes: `round-bezel`): Apple's round buttons are almost all bezel and magnify most of their body. Ours bends only in an ~11 px band.
  3. **Rim:** Apple's rim is a broader bright band (~2–4 px) with strong glints on round shapes. Ours is a deliberately thin 1px line (user's spec); Bold rim is the closest.
  4. **Blur:** the iOS Control Center panels are heavily blurred. Ours are sharp except over busy backdrops.
  5. **Shadow** (addressed: 0.03): neither reference shows a visible shadow; ours is faint but present.
- **Frame timing (superseded, see "This session"; tick intervals, not presentation):** press and split average **16.4–17.6 ms** (balanced press 17.63 mean because of one 33 ms first frame; balanced split 16.67; bold-rim press 16.70, split 16.41). The known occasional 20–33 ms first frame after the clock wakes is still there. Measure with `ags request glass press clock` or `split clock`, then `stats` → `lastAnimation`.
- **Content ink (lightGlass, glassModel.ts):** the ink is chosen from the mean luminance under the pill. The pill then needs 4.5:1 (`tint.contrast`) against the mean and 3:1 (`tint.worst`) against the backdrop's darkest/brightest tenth (`measure_quantile` 0.1/0.9). If that falls short, dark ink gets up to `max` of white tint and light ink up to `maxDim` of dimming. The first version used 4.5:1 against the tenth and dimmed the silk by 0.25, which was wrong for a dark wallpaper.
- **Busy-frost (busyFrost):** `measure_detail` is the mean neighbour difference of sRGB luma, taken in ~60px slices with the max used. It maps `GLASS.busy` from 0.015 to 0.06 → 0 to 3.5 px of frost per pill. Silk ≈ 0 and the beach start pill ≈ 1.6; all stripes pills hit 3.5. Frost also pulls the worst-tenth values toward the mean (`evens`). `param frost 0` overrides it to 0 (and the identity test sets that).
- **Press light:** `glow` 0.18 (screen blend) and `glow-radius` 28, spreading with the press spring from the press point (`set_glow`).
- Old notes, now resolved: squircle is 2 (true capsules). The dark tint over white is replaced by light glass plus ink flipping. The rim is no longer blocky: bezel lookups were already bilinear at texel centres, but the squircle profile's infinite edge slope folded the rim. Now `profile` 3 is used, plus 4-tap supersampling where the displacement varies (identity still 0 px).
- Seen once, not chased: mid-press on the silk, a faint vertical seam at the inner edge of the clock pill's bezel.

## Done (verified)
- **Layout:** the bar is a transparent 50px strip (exclusive zone 50) with three glass pills (start/workspaces, clock, status). The media pill splits off the clock. One full-bar Glass.Area draws them as a smooth-min union, and content sits above it in an overlay (FEATURE_MAP `bar.glass`, `bar.shell`).
- **Exact backdrop:** `wallprep/` (Rust, pinned to awww 0.12.1's Cargo.lock) decodes the wallpaper at native resolution and applies awww's crop (cover, centred) and Lanczos3 resize to 1920×1080 physical px. The shader texelFetches it 1:1.
- **Step 1, identity:** with all optics 0, the bar capture equals the glass-hidden capture and the wallprep file, with 0 mismatches over 1920×60. Checked on both the test and the real wallpaper (`tests/live/identity.sh`). The negative control (thickness only) differs by 29k px.
- **Step 2, optics:** on `testwall.sh`'s wallpaper, stripes stay straight in the pill centres and bend/magnify only at the bezel. Text under the clock pill's centre is undistorted.
- **Step 3, motion:** press squish and split/merge run at 16.67–16.70 ms mean frame interval. There are occasional single 20–33 ms frames, mostly the first frame after the clock wakes.
- **Step 4, power:** idle means 0 renders and +0 ns on the glass GL DRM client. A content resize (title, digits) snaps in one render. The tick runs only during press/split/merge/appear.
- **Reload:** `backdrop.ts` watches awww's per-output cache file, which is written right before the daemon gets the image. It runs wallprep during the transition and swaps after 1.6 s + 50 ms from that write. Measured: 1.77 s after `awww img` returned.
- **Launch line** in `~/.local/bin/ags`, kept in git as `native/glass/ags-launcher.sh` (install it to `~/.local/bin/ags`): GI_TYPELIB_PATH/LD_LIBRARY_PATH prepended. Works via `agsr` too.
- **wallprep** source is `native/glass/wallprep/` (Rust: `Cargo.toml`, awww 0.12.1's `Cargo.lock`, `src/main.rs`; usage in its header comment). Built by `rebuild.sh` (`cargo build --release`) and installed to `~/.local/bin/glass-wallprep`; `backdrop.ts` calls it as `glass-wallprep IMAGE W H RESIZE GRAVITY FILTER FILL OUT`.
- **Fallback:** verified. Without the typelib, a warning is logged and the pills get the `.material` CSS.

## How to verify
- Build and install: `~/.config/ags/native/glass/rebuild.sh` (wipes `build/`, meson setup `--prefix ~/.local --libdir lib`, compile, install; then `cargo build --release` of wallprep and install to `~/.local/bin/glass-wallprep`). Restart AGS afterwards.
- Pixel-exactness live check: `~/.config/ags/native/glass/tests/live/smoke.sh`.
  - Shows a top overlay layer surface for ~1.5 s (no focus, no workspace switch), runs `grim -o eDP-1`, and compares the pixels.
  - Pass = `mismatched 0` on every band.
  - Captures go to `$XDG_RUNTIME_DIR/glass-smoke/`.
  - Scripts: `tests/live/smoke.js` (Glass.Area alone), `smoke_both.js` (Picture vs Glass.Area plus raw texture download), `check.py`.
- GDK scale debugging: `GDK_DEBUG=misc gjs …` prints "preferred fractional scale" / "preferred buffer scale". Renderer: `GSK_DEBUG=renderer`.
- AGS tests (TS side): `cd ~/.config/ags && npm test` (234 pass) and `node --test widget/bar/glass/glassModel.test.ts`.
- Identity: `tests/live/identity.sh` → `mismatched 0` twice.
- Frames: `tests/live/frames.sh LABEL [N]` (real presentation intervals). GPU cost: `GLASS_TIME=1 ags run`, then `glass stats` › `gpu`. Main-loop blocks: `ags request glass probe 1500`, act, then `stats` › `probe`.
- Highlight captures: `tests/live/capture-highlights.sh OUTDIR TAG` (restores caffeine).

## Cleanup / state
- The wallpaper is restored (dark_silk_fold.jpg, via `awww img --transition-type none`, so no re-theme). AGS runs with the glass on (`enabled: true`, now committed as the default), preset bold-rim. Caffeine is in the user's state (on: hypridle not running), as before the session. The user is back on workspace 1. `native/glass/reference/` (the user's two Apple screenshots) is untracked.
- Installed outside the repo (required now that glass is the default; without the typelib the bar falls back to the regular material): `~/.local/lib/libglass-1.so*`, `~/.local/lib/girepository-1.0/Glass-1.typelib`, `~/.local/bin/glass-wallprep`, the launcher `~/.local/bin/ags` (copy in `native/glass/ags-launcher.sh`) and the cache `~/.cache/ags-glass/`. Remove the first three and the cache to uninstall; keep the launcher (it also carries the blur and font env).
- `native/glass/build/` and `wallprep/target/` are gitignored.
- Everything else is committed (`widget/bar/glass/config.ts` has no local change any more).

## Machine facts (checked 2026-11-22)
- AGS 3.1 (`aylurs-gtk-shell-git 3.1.2`), GJS 1.90.1, GTK 4.24.1, gtk4-layer-shell 1.3.0, Hyprland 0.57.2, Mesa 26.3.1, libepoxy 1.5.10.
- The config is GTK4 (`jsxImportSource: ags/gtk4`).
- GSK renderer: **Vulkan** (`GskVulkanRenderer`, the default; `GSK_RENDERER` is not set anywhere). Glass.Area's GL context comes up as GLES 3.
- Monitor: one, eDP-1, 1920×1080 physical, **scale 1.2** → 1600×900 logical, transform 0, position 0,0.
- Bar: layer `namespace="bar"`, top, exclusive, currently 1600×48 logical.
- Wallpaper:
  - Set by `awww`, via `~/.config/hypr/scripts/wallpaper-set.sh` and `wallpaper-init.sh`, which restores from `~/.cache/last_wall`.
  - No `--resize` flag is passed, so awww uses its default **`crop` (cover, centred)**.
  - `wallpaper-set.sh` uses `--transition-type grow --transition-pos center --transition-duration 1.6 --transition-fps 60`; init uses `--transition-type none`.
- Build toolchain present: gcc, meson, ninja, g-ir-scanner/compiler, valac, cargo. There is no PyOpenGL, PIL or numpy (the check scripts parse PPM by hand).

## Hard-won findings / gotchas
- **GJS can't call GL.** `GL-1.0.typelib` has only type aliases (`GL.int`, `GL.enum`, …) and no functions. That's why the helper is in C.
- **GskGLShader is dead in GTK 4.24.** GL, Vulkan and Cairo renderers all refuse it ("The renderer does not support gl shaders") and draw hot pink (255,105,180).
- **GtkGLArea renders at the integer scale factor** (ceil(1.2) = 2 → 3200×96 for the bar), and the result gets resampled, which blurs it. That's why Glass.Area is a plain GtkWidget with its own GdkGLContext and texture pool.
- **Surfaces themselves ARE truly fractional:** `gdk_surface_get_scale()` = 1.2, a 1920×60 MemoryTexture in a 1600×50 surface is exact, and bar text isn't downsampled. A late `wl_surface.preferred_buffer_scale(2)` in the GDK log is harmless; don't misread it as an override (I did once).
- **`gtk_snapshot_append_scaled_texture(…, NEAREST)` blends neighbouring texels** (~¼-texel mixes, 111,242 wrong pixels). **`gtk_snapshot_append_texture` is exact.** Use append_texture.
- **GdkGLTexture row 0 is the top row:** the shader uses `gl_FragCoord` with y pointing down and needs no flip. The smoke pattern's horizontal stripes catch a flip.
- **Pixel-exact sizes at 1.2:** logical sizes must be multiples of 5. Bar height 50 → 60 rows.
- **Don't call GL in GdkGLTextureBuilder's release callback:** it only marks the pool slot free; deletion happens on our next render with our context current. Slots still held by GTK at unrealize are leaked, not deleted (to avoid use-after-free).
- `gdk_gl_context_has_sync` is private API. GL 3.3 / GLES 3.0 always have `glFenceSync`.
- **Test scripts need** `LD_PRELOAD=/usr/lib/libgtk4-layer-shell.so` and `GDK_WAYLAND_DISABLE=ext_background_effect_manager_v1` (same as the AGS wrapper).
- **Never switch to Claude's Hyprland workspace in tests.** Layer surfaces with `KeyboardMode.NONE` are fine.
- Never run two `ags run` at once (they share `/run/user/$UID/ags.js`).
- **Test-only API:** `Glass.Area` has a read-only `texture` property (last frame, as a GdkTexture), used by `smoke_both.js`. Keep it or move it behind a debug flag. Read-only properties: `fb-width`, `fb-height`, `surface-scale`; method `get_error()`.

## More findings (highlights session)
- **The shader source lives only in `glass-area.c`** as a C string. Edit it there (each line is `"…\n"`). `half` is a reserved word in GLSL ES (it broke compilation once).
- The tick's frame time and wp_presentation can disagree: always judge smoothness by `stats` › `presented`, never by tick intervals.
- `glFinish` timing is useless here (the trivial pattern shader "took" 3 ms and the stalls caused drops); use the timer query.
- GTK keeps only ~16 frames of timings: presentation times are resolved during the animation (`resolveShown`).
- A highlight whose item only moved (layout) snaps; it travels only for a new item, or while already moving (the ws pip still growing through its CSS min-width transition).
- Accent colour comes from a hidden `.glass-accent` probe box in the bar overlay (`$primary`); Glass.Area only reads its own CSS colour.
- Recordings with `wf-recorder -g` include whatever windows are under the region.

## More findings (earlier phase)
- **awww's pixels are reproducible exactly:** same crates and versions, `into_rgba8`, U8x4 fast_image_resize with `fit_into_destination((0.5, 0.5))`. Its R/B swap doesn't affect a per-channel convolution. Physical size = (logical × round(scale × 120) + 60) / 120.
- awww writes `~/.cache/awww/<ver>/<output>` (`ns\0resize[:gravity]\0filter\0path`) after decode/resize, right before the daemon starts the transition. That's a reliable transition-start mark.
- **Composite in the shader, not the compositor:** pixels near pills are opaque (premultiplied edge blending in Hyprland would round ±1). Everything else is alpha 0, so awww's live transition still shows there.
- **Don't mark dirty in size_allocate:** GTK re-allocates the overlay's main child on every sibling relayout.
- **A droplet parked on its source's own rect** swells the smooth union by k/4 and pops on removal. Merge into a centre dot whose edge is more than k inside.
- matugen's post_hook runs `agsr`, so every wallpaper change restarts AGS. Startup computes the remaining transition time from awww's cache mtime.

## Decisions made
- The bar glass uses critically damped springs (press, split/merge), the one exception to "no springs" in DESIGN.md › Motion.
- A content-driven pill resize snaps; it doesn't morph (power, and the label jumps anyway).
- Identity mode also zeroes shadow, edge shade, chroma and squish (not only thickness/tint/specular). Otherwise those would differ from the bare wallpaper by design.
- Native helper in **C** (libepoxy), option (b). No LD_PRELOAD or libwayland shim (one turned out to be unnecessary).
- Bar height **50** approved.
- **Popups/notifications: regular glass** (same shader, `refract 0`, over Hyprland blur), via GlassSurface; see Glass rollout. Full refraction only for surfaces that are only ever over the wallpaper (desktop cards). If refraction over an empty desktop is wanted later, the overlap check must re-run on Hyprland window/workspace events, not only when the popup maps.
- Install to `~/.local` via meson; set `GI_TYPELIB_PATH`/`LD_LIBRARY_PATH` in the AGS launch line; keep one rebuild script for GTK ABI updates; the bar falls back to the regular material if `gi://Glass` fails to import.

## User requirements (verbatim)
> - Use a fragment shader that samples the wallpaper as a texture. Implement the full spec from the earlier prompt in the shader: SDF bezel, Snell's law refraction, specular rim, adaptive tint, regular/clear variants, and lens ramp-in instead of an opacity fade.
> - Press-squish and droplet merging (smooth-min of SDFs) must animate at 60fps. Send uniforms each frame; don't rebuild anything on the CPU.
> - Map the wallpaper correctly under each glass surface: use the layer-shell surface's position on its monitor, the wallpaper's scaling mode (fill/fit/center, same as my wallpaper tool), the monitor's scale factor (HiDPI), and handle multiple monitors.
> - Reload the texture when the wallpaper changes.
> - Only use glass on surfaces that never sit over other windows (bar/dock with an exclusive zone). For popups/notifications, list the options for me; don't fake it.
> - Then build a test version on the bar first, with tunable parameters (bezel width, thickness, IOR, specular, tint, light angle) in one config object. Check it against a high-contrast wallpaper with stripes and text before calling it done.
> - Do all wallpaper mapping in physical pixels: logical position × 1.2 scale → 1920×1080 output space, then apply awww's crop (cover, centered) for the wallpaper's actual dimensions. Use the GLArea's real framebuffer size in the shader, not the logical widget size. Verify there's no blur or offset at the bar edges.
> - Wait for the 1.6 s awww transition before reloading the texture (or crossfade old→new texture in the shader).
> - Install the helper to ~/.local via meson. Set GI_TYPELIB_PATH and LD_LIBRARY_PATH in the AGS launch line, add a single rebuild script for GTK ABI updates, and make the bar fall back to the regular material if gi://Glass fails to import instead of crashing.
> - My current wallpaper is dark and low-detail, so test with a temporary high-contrast stripes/text wallpaper, then switch back.

(Glass.Area replaced GLArea; "the GLArea's real framebuffer size" now means Glass.Area's texture size, `fb-width`/`fb-height`.)

## Liquid Glass spec (user's original, verbatim)

## 1. The core distinction (get this right first)

BLUR (glassmorphism, iOS 7–18 "materials"):
- A low-pass filter: it scatters light and destroys detail evenly across the whole surface.
- It has no geometry. The panel's shape has no effect on what you see through it.
- Typical recipe: backdrop-filter: blur(20px) + rgba(255,255,255,0.2) + 1px white border.
- THIS IS NOT LIQUID GLASS. If your result is mostly this recipe, you have failed.

LIQUID GLASS:
- A LENS, not frosted glass. It bends light; it does not scatter it.
- Content behind it stays mostly sharp. Any blur is minimal or zero.
- The distortion depends on geometry. The element is modelled as a slab of glass with a curved (convex) bezel around its edge:
  - Centre (flat region): almost no displacement. You see through it nearly undistorted.
  - Bezel (curved rim): strong refraction. Background content near the edge gets pulled, compressed and magnified, so straight lines behind it bend as they cross the rim.
- Specular highlights: a thin, bright rim light that follows the surface normal. It's brighter on the side facing the light, and in Apple's version it reacts to motion and interaction.
- Adaptive: tint, luminance and shadow change with the content behind it so it stays legible (darker or lighter backgrounds, stronger shadow when text scrolls under).
- Liquid behaviour: it squishes and stretches on press (spring physics), nearby glass shapes merge like droplets (metaball / smooth-min of SDFs), and elements appear by ramping the lensing strength up from 0, NOT by an opacity fade.

## 2. Physical model to implement (no hand-waving)

1. Shape: a signed distance field (SDF) of a rounded rectangle or squircle sized to the actual element. Never stretch a generic map, because refraction must scale with real pixel dimensions.
2. Height profile across the bezel (width ≈ 15–30px, configurable): use a convex squircle curve, e.g. h(t) = (1 − (1 − t)^4)^(1/4), where t = 0 at the outer edge and 1 at the inner edge of the bezel. Flat inside.
3. Surface normal from the derivative of the height profile, directed along the SDF gradient.
4. Refraction: apply Snell's law with IOR ≈ 1.5 (configurable) to a ray coming straight through the glass. Displacement = where the refracted ray lands on the background plane, given a glass thickness parameter. Displacement points INWARD (a convex lens converges, so the rim magnifies).
5. Encode the displacement into a map: R = x offset, G = y offset, 128 = zero, normalised so that the filter `scale` = max displacement in px.
6. Specular: intensity = f(dot(normal, lightDir)), restricted to the rim and kept thin. Optionally make it stronger along the top-left edge with a faint secondary on the opposite edge.
7. Optional chromatic aberration: sample R/G/B with slightly different displacement scales. Keep it SUBTLE. A visible rainbow is wrong.

## 3. Layer stack (bottom → top)

1. Refracted backdrop (displacement map applied to what's behind)
2. Very light blur, 0–2px at most, only if needed to hide sampling artifacts
3. Adaptive tint/luminance layer (sample average backdrop brightness if the platform allows)
4. Specular rim highlight
5. Subtle inner edge shading + soft outer shadow for separation
6. Content (text/icons) on top. Never apply the refraction to the content itself.

Support two variants: "regular" (more tint, for legibility) and "clear" (minimal tint; requires a dimming layer behind when used over bright or busy content).

(Note for the GPU version: step 5's displacement-map encoding comes from the SVG-filter approach. In the shader, compute the displacement directly per fragment, with no intermediate map texture needed, unless you want to cache it per shape.)
