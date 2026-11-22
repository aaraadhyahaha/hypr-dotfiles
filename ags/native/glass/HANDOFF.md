# HANDOFF: Liquid Glass for the AGS bar (native helper `Glass`)

## Phase & goal
Goal: a GPU Liquid Glass surface on the AGS bar that refracts the **wallpaper**. A Wayland client can't read other windows' pixels, so glass is only used on surfaces that never sit over other windows (the bar, which has an exclusive zone).

Approach chosen by the user, option (b): a small C helper `Glass` (GObject Introspection typelib) that AGS imports as `gi://Glass`. JS only sends uniforms per frame; the shader does all the work.

**Phase in progress:** infrastructure is done and verified pixel-exact with a test-pattern shader. **Next: the real Liquid Glass shader on the bar.**

There is no separate plan file; this note is the plan.

## Done (verified)
- `Glass.Area` (C, `glass-area.c/.h`): a plain `GtkWidget`.
  - Owns a `GdkGLContext` (GL or GLES; here it gets GLES 3).
  - Renders into its own GL texture of round(logical × `gdk_surface_get_scale()`), using a pool of 3 with a release callback.
  - Wraps each frame with `GdkGLTextureBuilder` plus a fence sync.
  - Draws it with `gtk_snapshot_append_texture` at the logical size.
  - Re-renders on size-allocate and on the surface's `notify::scale`.
- Built with meson and installed to `~/.local`.
- Live check: at bar geometry (1600×50 logical → 1920×60 physical, Vulkan, scale 1.2), the grim capture matches the 1 px stripe + edge-ring pattern exactly (0 mismatches, only pure colours), with no y flip and no offset at the edges.

## Open bugs
None known. The test-only `texture` property (below) is intentional.

## Remaining (in order)
1. **Bar height 48 → 50 logical** (user approved). 50 × 1.2 = 60 physical rows; 48 gives 57.6, which can't be pixel-exact. Look up `bar.shell` in `~/.config/ags/FEATURE_MAP.md` (`widget/bar/Bar.tsx`, `styles/_bar.scss` L1–37: margin/padding/min-height).
2. **AGS launch line:** in `~/.local/bin/ags` (the wrapper; it already exports `GDK_WAYLAND_DISABLE` and `FREETYPE_PROPERTIES`), add
   `GI_TYPELIB_PATH=$HOME/.local/lib/girepository-1.0` and `LD_LIBRARY_PATH=$HOME/.local/lib`, prepended to any existing values.
3. **Bar fallback:** import `gi://Glass` guarded (dynamic `import()` in try/catch). On failure, the bar uses the regular material (current CSS) instead of crashing.
4. **Real shader** in `glass-area.c`, replacing `FRAG_SRC`. Implement the full spec below in GLSL:
   - SDF rounded-rect/squircle per shape, in physical px.
   - Bezel height profile h(t) = (1 − (1 − t)^4)^(1/4); normal from dh/dt along the SDF gradient.
   - Snell refraction with IOR and thickness; inward displacement.
   - Thin specular rim from dot(normal, light); optional subtle chromatic aberration.
   - Adaptive tint from average backdrop luminance; regular/clear variants.
   - Inner edge shading and a soft outer shadow.
   - Lens ramp-in: lens strength 0 → 1, not an opacity fade.
5. **Uniform API (GObject):** setters JS calls every frame from a tick callback, with no CPU rebuilds:
   - shape rects (all bar glass pills inside ONE full-bar Glass.Area, so smooth-min merging works)
   - per-shape squish/press, merge k, lens ramp
   - tunables: bezel width, thickness, IOR, specular, tint, light angle, variant

   Keep the tunables in one config object on the TS side.
6. **Wallpaper texture + mapping, all in physical px:**
   - surface's logical position on its monitor × scale (1.2) → 1920×1080 output space;
   - then awww `crop` = cover, centred, using the wallpaper image's real dimensions;
   - multi-monitor: map per monitor (only eDP-1 today);
   - load the image with GdkTexture/glycin; upload once per wallpaper.
7. **Wallpaper change:** watch `~/.cache/last_wall` (written by `~/.config/hypr/scripts/wallpaper-set.sh`). Reload after the **1.6 s** awww transition, or crossfade old → new texture in the shader.
8. **Motion at 60 fps:** press-squish (spring) and droplet merging (smooth-min of SDFs). Uniforms only.
9. **Verify:** temporarily switch to a high-contrast stripes + text wallpaper, check the bezel refraction, the flat centre and the edges at native resolution with grim, then **switch back** to the current wallpaper `/home/aaraadhya/Pictures/Wallpapers/dark_silk_fold.jpg` via `wallpaper-set.sh`.
10. Add a FEATURE_MAP.md entry (e.g. `bar.glass` / `native.glass`) and, if visual rules change, a DESIGN.md note.
11. Once the real shader replaces the pattern, keep `tests/live/smoke.sh` useful: add a `pattern` debug mode or uniform to Glass.Area.

## How to verify
- Build and install: `~/.config/ags/native/glass/rebuild.sh` (wipes `build/`, meson setup `--prefix ~/.local --libdir lib`, compile, install). Restart AGS afterwards.
- Pixel-exactness live check: `~/.config/ags/native/glass/tests/live/smoke.sh`.
  - Shows a top overlay layer surface for ~1.5 s (no focus, no workspace switch), runs `grim -o eDP-1`, and compares the pixels.
  - Pass = `mismatched 0` on every band.
  - Captures go to `$XDG_RUNTIME_DIR/glass-smoke/`.
  - Scripts: `tests/live/smoke.js` (Glass.Area alone), `smoke_both.js` (Picture vs Glass.Area plus raw texture download), `check.py`.
- GDK scale debugging: `GDK_DEBUG=misc gjs …` prints "preferred fractional scale" / "preferred buffer scale". Renderer: `GSK_DEBUG=renderer`.
- AGS tests (TS side): `cd ~/.config/ags && npm test`.

## Cleanup / state
- No temporary system state: the wallpaper is unchanged and no test processes are running.
- Installed outside the repo: `~/.local/lib/libglass-1.so*` and `~/.local/lib/girepository-1.0/Glass-1.typelib`. Remove those to uninstall.
- `native/glass/build/` is gitignored.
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

## Decisions made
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
