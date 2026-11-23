# HANDOFF: Liquid Glass for the AGS bar (native helper `Glass`)

## Phase & goal
Goal: a GPU Liquid Glass surface on the AGS bar that refracts the **wallpaper**. A Wayland client can't read other windows' pixels, so glass is only used on surfaces that never sit over other windows (the bar, which has an exclusive zone).

Approach chosen by the user, option (b): a small C helper `Glass` (GObject Introspection typelib) that AGS imports as `gi://Glass`. JS only sends uniforms per frame; the shader does all the work.

**Phase: LOOK TUNING, waiting on the user.** The glass works and is verified (tag **`liquid-glass-v1`** at 3fe92fd). Commit 70883cd added four presets, light glass with flipping content ink, busy-frost and the press light. The committed default is `GLASS.enabled = false`; the user keeps `true` as an **uncommitted local change** (leave it). **Next:** the user picks a preset from the comparison sheet and gives feedback. Iterate with `ags request glass preset <name>` / `ags request glass param <name> <value>`. After approval: write the final values into `config.ts`, re-run identity (0 px) and frame timing, restore the wallpaper, update these notes, commit, and **ask** whether to switch the `enabled` default to true.

## Feature flag (`GLASS.enabled`)
- **false (current):** `Bar.tsx` renders `ClassicBar`, the pre-glass bar (48px, one `.body` under Hyprland's `ags-blur` layer rule). `glass.ts` skips `import("gi://Glass")`, no `BarGlass` is built, so no Glass.Area, GL context, file monitor or wallprep run. `WindowTitle` goes back to `hexpand` + `maxWidthChars={0}`. `ags request glass` answers "glass disabled". The bar CSS for the classic bar is scoped `window.Bar:not(.liquid)`.
- **true:** `GlassBar`: window class `Bar liquid glass|material [editing]`, the 50px strip of pills; glass CSS is scoped to `.liquid` / `.glass-*` / `.scrim`.
- Kept regardless of the flag: the CPU % label is `widthChars={4}` (`SysMini.tsx`; with 3, "100%" overflowed and the row jittered 4px).
- Verified 2026-11-22 (flag off): bar layer 1600×48 as before; a grim capture matches the pre-glass commit 5c1c1a3 run from a worktree with the same CPU fix, except the live CPU/RAM digits and one blur pixel off by 1. Against pure 5c1c1a3 the only extra change is the CPU icon/readout shifting one character left (the kept fix). `/proc/<gjs>/maps` has no libglass, and `~/.cache/ags-glass/*.glw` isn't rewritten. Flag on: `tests/live/identity.sh` still gives 0 mismatches on both comparisons.

## Re-enabling
1. Set `enabled: true` in `widget/bar/glass/config.ts`.
2. `~/.config/ags/native/glass/rebuild.sh`: rebuilds and installs `libglass-1.so` + `Glass-1.typelib` (meson) **and** `glass-wallprep` (cargo). Needed after any GTK update since the glass was last built.
3. Rebuild wallprep on its own if only awww changed: copy awww's new `Cargo.lock` into `wallprep/`, then
   `cargo build --release --manifest-path ~/.config/ags/native/glass/wallprep/Cargo.toml && install -Dm755 ~/.config/ags/native/glass/wallprep/target/release/glass-wallprep ~/.local/bin/glass-wallprep`
   (rebuild.sh does the same as its last step).
4. Make sure `~/.local/bin/ags` is the launcher: `diff ~/.config/ags/native/glass/ags-launcher.sh ~/.local/bin/ags` (if it's missing: `install -Dm755 ~/.config/ags/native/glass/ags-launcher.sh ~/.local/bin/ags`). It prepends `GI_TYPELIB_PATH`/`LD_LIBRARY_PATH`; it was left in place while the flag is off (harmless).
5. Restart with `agsr` (or Super+Shift+R). Check: `ags request glass stats` shows `"backdrop":true`, and `native/glass/tests/live/identity.sh` prints `mismatched 0` twice.

## Tuning notes
- **Latest comparison sheet:** `~/.cache/ags-glass/glass-presets.png` (7120×1130, made 2026-11-23). Rows are presets; columns are the real wallpaper (dark_silk_fold), the light photo `~/Pictures/Wallpapers/aerial_beach.jpg` and the stripes test wallpaper, each bar at native 1920×60. The last two columns are 4× rim crops: the stripes with busy-frost off (left cap of the start pill), and the beach clock pill. Recapture with `tests/live/capture-presets.sh OUTDIR`. That script sets wallpapers with `awww img --transition-type none`, so matugen doesn't re-theme or restart AGS. It only captures; the sheet was assembled with `magick` by hand (label column, +append per row, -append rows).
- **Presets** (`PRESETS` in `widget/bar/glass/config.ts`; each overrides `GLASS.shader` and the regular tint):
  - **Clear** (bezel 9, thickness 7, specular 0.55, rim 1.0, shadow 0.08, chroma 0.01, tint base 0.04): barely there. Nearly invisible on the silk except for a thin rim line. The narrow lens squeezes the stripes into small fragments at the caps.
  - **Balanced** (default; bezel 11, thickness 10, specular 0.7, rim 1.1, shadow 0.12, edge-shade 0.05, chroma 0.015, base 0.08): a calm clear centre, a liquid bezel and a crisp 1px lit rim. On the silk it reads through the rim plus a slight lift.
  - **Frosted-light** (frost 1.2 always, base 0.16, max 0.38): a whiter, softly blurred body. On the silk the brighter glass flips the start/status pills to dark ink over the lighter purple, and some muted text (CPU %, timer) gets low-contrast there.
  - **Bold rim** (bezel 15, thickness 14, specular 1.0, rim 1.4, secondary 0.45, shadow 0.16, edge-shade 0.1, chroma 0.025): the most visible: a wider, stronger lens and a brighter rim. A blue fringe shows at the 4× crop where stripes cross the rim (chroma).
- **Differences vs the Apple references** (`native/glass/reference/`, untracked, watermarked press shots), biggest first:
  1. **Colour:** Apple's glass takes on the backdrop's hue and is brighter and more saturated (luminous blue over blue). Ours is a neutral white lift. Possible fix: a saturation-boost param on the refracted backdrop.
  2. **Bezel width:** Apple's round buttons are almost all bezel and magnify most of their body. Ours bends only in an ~11 px band.
  3. **Rim:** Apple's rim is a broader bright band (~2–4 px) with strong glints on round shapes. Ours is a deliberately thin 1px line (user's spec); Bold rim is the closest.
  4. **Blur:** the iOS Control Center panels are heavily blurred. Ours are sharp except over busy backdrops.
  5. **Shadow:** neither reference shows a visible shadow; ours is faint but present.
- **Frame timing (2026-11-23, after this work):** press and split average **16.4–17.6 ms** (balanced press 17.63 mean because of one 33 ms first frame; balanced split 16.67; bold-rim press 16.70, split 16.41). The known occasional 20–33 ms first frame after the clock wakes is still there. Measure with `ags request glass press clock` or `split clock`, then `stats` → `lastAnimation`.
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

## Open bugs
None known.

## Remaining
1. The user picks a preset and gives feedback (see Phase). Candidate next step: a saturation boost (difference 1 vs the references).
2. Optional: crossfade old → new backdrop instead of the swap after the transition.
3. Popups/notifications stay on the regular material (decision below).
4. FEATURE_MAP `bar.glass` line ranges are stale after 70883cd (glass.ts, config.ts, glass-area.c grew).

## How to verify
- Build and install: `~/.config/ags/native/glass/rebuild.sh` (wipes `build/`, meson setup `--prefix ~/.local --libdir lib`, compile, install; then `cargo build --release` of wallprep and install to `~/.local/bin/glass-wallprep`). Restart AGS afterwards.
- Pixel-exactness live check: `~/.config/ags/native/glass/tests/live/smoke.sh`.
  - Shows a top overlay layer surface for ~1.5 s (no focus, no workspace switch), runs `grim -o eDP-1`, and compares the pixels.
  - Pass = `mismatched 0` on every band.
  - Captures go to `$XDG_RUNTIME_DIR/glass-smoke/`.
  - Scripts: `tests/live/smoke.js` (Glass.Area alone), `smoke_both.js` (Picture vs Glass.Area plus raw texture download), `check.py`.
- GDK scale debugging: `GDK_DEBUG=misc gjs …` prints "preferred fractional scale" / "preferred buffer scale". Renderer: `GSK_DEBUG=renderer`.
- AGS tests (TS side): `cd ~/.config/ags && npm test`.

## Cleanup / state
- The wallpaper is restored (dark_silk_fold.jpg). AGS runs with the glass on (local uncommitted `enabled: true`), preset balanced. `native/glass/reference/` (the user's two Apple screenshots) is untracked.
- Installed outside the repo (left in place while parked; unused with the flag off): `~/.local/lib/libglass-1.so*`, `~/.local/lib/girepository-1.0/Glass-1.typelib`, `~/.local/bin/glass-wallprep`, the launcher `~/.local/bin/ags` (copy in `native/glass/ags-launcher.sh`) and the cache `~/.cache/ags-glass/`. Remove the first three and the cache to uninstall; keep the launcher (it also carries the blur and font env).
- `native/glass/build/` and `wallprep/target/` are gitignored.
- Everything else is committed.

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

## More findings (this phase)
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
- **Popups/notifications: regular material only** (tint + rim + shadow, no refraction) for now. If option 2 (refract only over an empty desktop) is added later, the overlap check must re-run on Hyprland window/workspace events, not only when the popup maps.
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
