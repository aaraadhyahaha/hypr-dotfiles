# Shell Principles

This file explains why the shell looks and behaves the way it does. `DESIGN.md` says how: tokens, sizes, curves.
When the two disagree, fix `DESIGN.md`, or come back here and change a principle on purpose.

The structure follows the big platforms' guidelines (Apple's HIG, Material, Fluent, GNOME's HIG): a few named principles,
a fixed order for settling conflicts, and a record of rulings. Each principle below has:

- a **rule**,
- **why** we hold it,
- **here**, how it already shows in this shell,
- a **test** you can check on a screenshot, a capture or a keyboard walkthrough,
- what we **never** do.

A change no principle supports is a matter of taste: it goes to the user, not into the code.

---

## P1 · Defer to the work

**Rule.** The shell is a frame around the user's windows. At rest it should go unnoticed, and it speaks up only when something needs the user.

**Why.** People come for their apps, not for the bar. If chrome competes with content, the whole desktop feels cheap and noisy.

**Here.** The bar's shade is only as dark as the wallpaper needs. Panels have no borders. Only urgent workspaces and critical
toasts carry `$mb-alert`. Desktop widgets stop ticking while windows cover them. Surfaces close the moment they're dismissed.

**Test.** In a screenshot of ordinary work, the eye goes to the window, not the shell. Nothing moves while the user is idle.
Nothing pulses unless it's urgent. Nothing takes focus the user didn't ask for.

**Never.** Ambient animation, badges for things the user can't act on, colour used only for interest,
or a surface that opens itself without a cause the user can name.

## P2 · One focal point

**Rule.** Every surface has one primary thing, and its hierarchy is built from size, weight and position before colour.

**Why.** If a glance can't find the main thing in about half a second, the layout has failed, however polished its parts are.

**Here.** The Control Center's tiles lead and the sliders follow. The launcher's search field leads and the results follow.
In a Bloom header, the read-out is large and centred.

**Test.**
- Squint at the screenshot, or blur it by 8px: one region still stands out.
- One surface uses at most 3 type sizes and 2 weights.
- There is one accent per surface, except where an on-state is the accent.

**Never.** Two things shouting at once. Bold used as decoration. Hierarchy carried by colour alone.

## P3 · Stillness: what doesn't change doesn't move

**Rule.** Geometry stays put. Layout shift is a bug, not a style.

**Why.** Things moving under the cursor cause misclicks and come across as cheap. Stable geometry is most of what makes software feel "solid".

**Here.**
- Live numbers use tabular figures and a constant width.
- The clock never moves for the media pill.
- The launcher is pinned to the top, so the search field holds still.
- No surface animates its size.
- Window titles cross-fade with no travel.

**Test.** Record the surface while its data changes (volume up, a number going from 9 to 10, a result list growing).
Anything that wasn't meant to move moves 0px.

**Never.** `widthChars` holes, centring that recentres as content changes, popovers that grow every frame,
or hover states that change size.

## P4 · Motion explains

**Rule.** Every animation answers one of three questions: *where did this come from*, *where did it go*, or *what changed*.
Motion that answers none of them is removed.

**Why.** Motion is information about space and cause. Decorative motion costs attention and frames, and tells the user nothing.

**Here.**
- Every surface has a home edge and leaves the way it came.
- Bloom menus grow from the thing that opened them.
- The workspace highlight travels as a droplet.
- Exits are faster than entrances (200 vs 320ms).
- Everything is interruptible and taken from `motionTokens.ts`.

**Test.**
- Capture frame strips at 60fps. Each motion's origin is obvious.
- No frame drops at scale 1.5.
- A second input mid-animation redirects it without snapping.
- With animations turned off, everything still works.

**Never.**
- Bounce for fun: `pop` and the dock hop are the only overshoots.
- Infinite loops.
- Hardcoded durations.
- Scaling a surface whose render is over budget.
- An animation that drops frames. A janky flourish is worse than none.

## P5 · Honest affordance

**Rule.** What can be clicked looks clickable at rest. What can't never reacts. On, off, selected and disabled are each unmistakable,
and each has exactly one look.

**Why.** Users shouldn't have to hover to find out what's interactive. A state that is ambiguous makes users doubt every other state in the shell.

**Here.**
- Bloom's "clickable looks clickable at rest": every row has an icon or a control.
- Headers never react to hover.
- The one on-state rule: solid ink, never a colour. List selection uses `$secondary-container`, so it never competes with toggles.
- Toggles show a real switch.

**Test.**
- Cover the cursor: in a still screenshot, a stranger can point out every interactive element.
- Every toggle can be read as on or off in grayscale.
- Disabled elements are dimmed and inert.

**Never.** Hover-only discovery of actions, a second "on" colour, text that looks like a button, or a button that looks like text.

## P6 · Instant, truthful feedback

**Rule.** Every input is acknowledged within about 100ms, and what the shell shows is what the system actually did.

**Why.** Under about 100ms feels like direct manipulation. Past about 400ms the user's attention breaks.
A UI that claims success before the system has acted teaches users to distrust it.

**Here.** Hover and press take `$dur-fast` (90ms). The OSD answers every volume or brightness key. Toggles reflect the service state,
not just the click.

**Test.**
- Time click → first visible change from a capture: ≤ 1 frame for press, ≤ 100ms for the result, or a visible progress state.
- Kill the service mid-toggle: the UI ends in the true state.

**Never.**
- A click with no response.
- Spinners for things under 400ms.
- Optimistic state that never reconciles with the system.
- Errors that are only logged.

## P7 · Keyboard first, pointer complete

**Rule.** Every surface can be opened, navigated, acted on and dismissed from the keyboard. Every pointer target is generous.

**Why.** This is a tiling compositor: the user's hands are on the keys. The pointer is the second path, and it must still be complete.

**Here.** The IPC keybinds open every surface. The workspace buttons fill the bar's height, so the 8px pip is only the visual.
Hidden buttons can't take focus.

**Test.**
- Do the main task of the surface with the mouse unplugged.
- Esc always closes the topmost surface.
- Focus is always visible, and arrow and Tab order follows reading order.
- Every hit target is ≥ 24×24px (WCAG 2.2 target size), and a row's whole width is clickable.

**Never.** Focus traps, invisible focus, actions reachable only by hover or right-click, or hit areas the size of the glyph.

## P8 · One kit, one way

**Rule.** The same job uses the same component everywhere. A new pattern is allowed only when the kit can't do the job,
and the new pattern then joins the kit and `DESIGN.md` in the same change.

**Why.** Consistency is what lets the user learn the shell once. Every one-off makes the rest of the shell look accidental.

**Here.** Bloom rows, tiles and pills; the `interactive`, `tile`, `on-state` and `panel` mixins; colour, spacing and radius tokens;
`<Icon>` with Pane Symbols only.

**Test.**
- `grep` for raw values (hex, `rgba(<number>`, durations, off-scale px): zero.
- Every new widget is assembled from kit parts, or its PR adds the part to the kit.

**Never.** Per-widget margins, a "slightly different" row, a second icon family, or the right token used for the wrong role
(`$primary` as a background tint, for example).

## P9 · Optical, not mathematical

**Rule.** Judge alignment, centring and spacing by eye on the real display, then encode the correction.

**Why.** Geometry that is correct in numbers can still look wrong. Round shapes, glyph ink and text baselines all need nudging.
Premium interfaces are full of invisible corrections.

**Here.**
- Concentric radii (inner = outer − padding).
- Bare content goes 18px from a Bloom panel's edge.
- Nerd Font Propo is used because the plain variant's ink is off-centre.
- SF tracking is added per size.
- Images sit on even logical positions at scale 1.5.
- Rendering choices are made with `fontbench`.

**Test.**
- Inspect a 1:1 capture at 1.5 scale, zoomed 400%.
- Glyphs look centred in their highlights.
- No corner touches or crosses a curve.
- Text and images are crisp: no half-pixel blur.

**Never.** Trusting the CSS box over the pixels, or soft images and soft text.

## P10 · Every state is designed

**Rule.** A surface isn't done until each of these looks intentional:
- empty, one, many and overflowing,
- loading and error,
- long text in any field,
- light and dark wallpapers,
- scale 1.0 and 1.5,
- every monitor it can appear on.

**Why.** Users meet the edge cases every day. A surface designed only for its happy path falls apart the first time real data hits it.

**Here.** Corrupt desktop layouts fall back to the default layout. The media pill exists only while a player does.
Desktop layouts adapt across grids.

**Test.** Each state the change touches has been looked at, not assumed.

**Never.** Clipped text with no ellipsis, an empty panel with no message, a raw error string, or contrast that only works on one wallpaper.

## P11 · Restraint

**Rule.** Remove before adding. Every effect has a job: blur, shadow, gradient, glow, border or animation.
If you can't name its job, delete it.

**Why.** What feels premium is mostly what's absent. Effects stacked to look expensive are the most reliable sign of slop.

**Here.**
- Panels have no borders and no shader rim; only state gets an edge.
- Popovers have no box-shadow.
- Glass only on surfaces that never sit over windows.
- Bloom's seven fixed tones instead of open-ended colour.

**Test.**
- For each effect on the surface, state its job in one sentence. Remove anything you can't explain.
- Then remove one more thing and compare. If the surface isn't worse, keep it removed.

**Never.**
- Border plus shadow plus fill on one element.
- Gradients for decoration.
- Glassmorphism used as a theme.
- Emoji as icons.
- Adding a setting instead of making a decision.

---

## When principles conflict

Higher wins, but the user makes every call. When two principles pull different ways and no precedent covers the case,
stop and ask the user before acting, even if the order below makes the answer look obvious. The user may have forgotten
this order, so the question must:

- name the principles involved and the concrete choice,
- give the winner this order suggests.

Write the user's ruling under **Precedents** in the same change.

1. **P6 truth and P7 access.** The user can operate the shell and can trust what it says.
2. **P3 stillness.** Nothing moves out from under the user.
3. **P1 deference and P2 focus.** The work comes first, and each surface reads at a glance.
4. **P5 affordance and P8 consistency.**
5. **P4 motion, P9 optics, P10 states.** The craft.
6. **P11 restraint.** Restraint bounds everything above it. When in doubt, it is the tie-breaker: do less.

## Precedents

Each precedent records a decision, the principles it weighed and who ruled on it. Add new ones as reviews settle them.

- **Control Center slides instead of scaling.** P4 (a bloom from its source) lost to the frame budget (P4's own "never drop frames").
  Large panels get `bloomLarge`.
- **Popovers are solid, not glass.** P1 and P11 over novelty. Glass over windows read as noise, so glass stays on surfaces that never sit over windows.
- **Panels lost their rims.** P11: a rim had no job once state edges existed.
- **The open state energizes the pill instead of filling it.** P5 and P9: a flat accent fill turned muddy over complementary backdrops.
- **The launcher is clear glass and doesn't move.** It replaces "Search sheets are near-solid" (an 87% fill, ruled
  2026-12-13), and no window follows that one any more: Files and Clipboard are modes of the launcher now. The user
  picked a clearer, Spotlight-like panel (50% tint dark, 55% light) that darkens over windows and widgets (80%, 68%),
  because at 50% names over a white window fell to 2.5:1 (P10). It opens, searches, selects and changes mode in one
  frame: no slide, no fade, no travelling droplet. Spotlight feels quick because nothing waits for an animation (over
  "every surface has a home edge"). A flat tint and a thin rim in CSS over Hyprland's blur, not the glass shader.
  Ruled by the user on a prototype, 2026-12-20.
- **The Control Center is Liquid Glass.** The user's ruling over "Popovers are solid, not glass" (P1, P11), for this
  popover only: the project's own shader (`Glass.Area`), not CSS or compositor blur alone. Ruled 2026-12-15, `cc` revamp.
  Same review: header, CPU/RAM/Temp graphs and the battery line leave the panel (they stay in the bar's popovers).
- **Pomodoro is Liquid Glass too.** The second exception to "Popovers are solid, not glass": the Control Center's grid,
  glass and ink. Rings stay in the ink and glyphs on white buttons are the Control Center's blue: phase-coloured
  rings, then phase-coloured glyphs (a red pause), were rejected. Ruled by the user, 2026-12-15.
- **The bar's centre, system, screenshot and battery surfaces are glass modules too.** The user asked for them to match
  the Control Center and Pomodoro (2026-12-15), so the date menu, media, system and battery popovers and the screenshot
  toolbar share its grid, ink and white on-states, and their fixed tones are gone. One colour stays: a reading past its
  limit (low battery, heat, a full disk) takes the alert coral (P5). That last part is a default, not yet ruled on.
- **Context menus, power and privacy are glass too.** The user asked for the desktop's menus, the power menu and the tray
  menus to match the bar (2026-12-15). Menus are one glass card, not separate modules: their rows are a list. The dock's
  menu and settings follow so no right-click looks different. The power tiles' and
  Quit/Remove's colours are gone, and the dock's hover previews stay solid. Approved by the user, 2026-12-15.
- **The dock's menu is the model for every context menu.** Desktop and widget menus were narrower and wore full glass over
  the bare wallpaper, text-field menus had rounder corners; the user asked for all of them to match the dock's, 2026-12-24.
- **A context menu's selection is neutral and instant.** The user asked for the feel of macOS's highlight between two
  options; its solid blue was tried and was too blue, so it is a lift in the ink (2026-12-16). Over "highlights on glass are glass" and the travelling droplet: in a list swept at speed, any
  tween trails the pointer. Menus only.
- **Control Center ink: per module, with a contrast floor.** Ink follows each module's backdrop and the glass dims behind
  white text until it reads. P10 (every wallpaper) over P5/P8 (identical buttons may differ in ink), against the conflict
  order. All-white ink was rejected. Ruled 2026-12-15, `cc` review.
- **The Control Center goes tinted over desktop widgets.** P6: full glass paints wallpaper over a widget under it, so a
  widget under the panel counts like a window. Ruled 2026-12-15.
- **Night Light and Dark Mode differ by shape.** P5: Dark Mode gets a half-filled circle, Night Light keeps the crescent.
  Ruled 2026-12-15. Since 2026-12-24 Night Light is a low sun: the moon by the clock means Do Not Disturb, and one
  icon can't mean both. The user.
- **Capsules that open a panel show a chevron.** P5 (no hover-only actions) over matching macOS Tahoe, which shows none.
  Ruled 2026-12-15.
- **Control Center panels stay dark enough to read everywhere.** P10 (readable on every wallpaper) over P8 (more
  wallpaper showing through): the large-glass floor keeps `lightWorst: 6`, so on busy wallpapers like sequoia the Wi-Fi,
  Bluetooth and audio panels are near-solid dark. Option 5 was rejected: sub lines fell to about 3.5 to 4.1:1 on stripes.
  Ruled 2026-12-15, `cc` review.
- **Desktop widgets are frosted, not Liquid Glass, and in one ink.** The user wanted them close to macOS and iPadOS 26 but
  "not completely glassy": neutral frost and a bright edge, no lens. One fixed colour per widget was mocked up and
  rejected ("I've always restricted against many colors"), so colour is only for a warning. Ruled 2026-12-16. On
  2026-12-31 the user asked for the widgets to line up with the Todoist widget and confirmed that the frost stays: they
  share its corner, head, hairline, type and rows, not its dark material.
- **The dock answers a dragged file by itself, not with a box.** The grey square behind the target looked poor; the icon
  swells, a label says what letting go does and the Trash opens its lid. Dimming the other icons was shown and not
  picked. Ruled by the user, 2026-12-17.
- **One home each.** A control lives in one place: the bar shows status, the Control Center holds what you turn on
  for a while, the rest is in the Settings app (`settings`). Screenshot, keep awake and power left the bar; the
  Control Center is in the corner. The user found a Control Center of twelve round buttons crowded and asked for it
  slimmer, then for this one to be built from the prototype, 2026-12-22.
- **Toasts drop from under the clock.** P4: they come from where the notification center is. The user liked it in the
  prototype, 2026-12-22.
- **The Todoist widget looks like the bar's menus.** Over "Desktop widgets are frosted", for this widget only: the user
  asked for it to match the bar's context menus, 2026-12-28.
- **A flat, still menu bar replaces the glass pills.** The user wanted macOS's: white ink only (black is banned, a shade
  balances light wallpapers), menus always dark, shortcuts as symbols, and nothing on it or opened from it moves. Clock,
  notifications and toasts go to the right (over "Toasts drop from under the clock" in the centre), and sound, Bluetooth,
  Wi-Fi and battery get menus of their own, which loosens "One home each". Ruled on a prototype, 2026-12-24.
- **The menu bar's panels look like its menus.** Pomodoro, calendar and notifications, and the Control Center share the
  menus' card instead of floating glass modules, "just like macOS". The shade has to be barely seen, tray icons are
  white, a moon by the clock means Do Not Disturb, floats can't rest under the bar, and Force Quit doesn't ask.
  The user, 2026-12-24.
- **The Control Center is a menu, not tiles.** Tiles inside the menus' card looked out of place on the bar; the user asked
  for the best layout and picked rows over a strip of four icon buttons on a prototype, 2026-12-24. Each row does one
  thing, so the Wi-Fi and Bluetooth switches are in their side menus, one step further. Replaces the grid, the capsules
  and their chevron rule above.
- **The player panel lost its tiles too.** It was the last panel of the bar with modules on its card, and the user called it
  outdated beside the others, 2026-12-25. Same parts, laid out as a menu: hairlines, the Control Center's slider line, and
  players as checked rows.
- **The screenshot toolbar and the widget gallery follow the shell's two looks.** The user found both outdated,
  2026-12-25. What acts on the screen is a menu: the toolbar is one menu card instead of six glass bubbles (over
  "screenshot surfaces are glass modules" above). What you browse is an app: the gallery has Settings' sidebar, search,
  title and segments, and its blue selection is gone.
- **The OSD is a menu card too.** The user found it out of date beside the rest, 2027-01-01. It acts on the screen, so it
  follows the toolbar's ruling above: the menus' card, outline signs and the Control Center's slider line, no glass.
- **Toasts and the screenshot preview are menu cards.** The user asked for them to follow the OSD, 2027-01-01. A toast looks as
  it will in the notification center it drops from; only a critical one has a coloured edge.
- **The wallpaper picker is an app, not a menu.** The user asked for it to leave glass as well, 2027-01-01. You browse it and
  Settings opens it, so by the gallery's ruling above it has Settings' ground and title. The ring is what Enter applies, the
  check is the one in use, both in ink. That it follows Settings and not the menus' card is a default, not yet ruled on.
- **Right-click menus are the menu bar's card.** Over "Context menus, power and privacy are glass too" and its shader: the user asked
  for them to follow the rest, 2027-01-01. Same dark card, ink, outline signs and selection; they keep the dock menu's measure, as
  ruled 2026-12-24.
- **The glass shader is gone.** With nothing left wearing it, the user had the engine removed, 2027-01-01. The glass rulings above
  are history. "Glass" for the launcher means a tint over Hyprland's blur.
- **On is ink, everywhere.** Switches were white with a dark knob in the bar, white with a blue one in the dock's popover and
  blue in Settings. P5 (one look per state): the bar's look won, and the blue glyphs of the glass modules went with it. Do Not
  Disturb is a switch in both places, with the moon it has on the bar. The overview's active card, the dock's dots and the
  screenshot selection dropped the accent too. Bar menus keep their smaller rows; context menus stay the dock's.
  Ruled by the user, 2026-12-24.
- **Outside apps are ink too.** Their accent was the wallpaper's colour while the shell's "on" was ink. GTK and Qt controls, the
  prompt and the lock screen now take the ink; colour is left to content and warnings (P8, P11). The user, 2026-12-24.
- **The system is called Tacet.** Its mark (a rest between two staff lines) replaces Arch's logo on the bar and heads the About page.
  SF Pro is the text everywhere, the whole bar included; a serif (Newsreader, as Tacet Serif) is for the main stage only (large clocks, timers, page titles).
  It replaced digits of our own, which didn't sit with SF Pro. The user, 2026-12-24.
- **The lock screen's clock flies into the bar.** An exception to P3 and to the still menu bar: the system's one signature move.
  The user, on a prototype, 2026-12-24.
- **The admin password prompt is a card, not a stage.** Dimming and blurring the whole screen, like the lock screen, was the other
  choice; the user wanted it subtle, without the whole screen taken over. Picked on a prototype, 2026-12-24.
- **River's pill is a river.** A stretch of the River website's meander, no glass: colour always on, water that drifts in silence, springs.
  Exceptions to P1 (no ambient movement, no colour for interest) and to P4's curves, only here: it is up only while the user speaks. They
  found the menus' glass with a white level "underwhelming", picked this over a second direction and called the prototype "absolutely
  perfect". Water never stops beside still text: the words float on it. The user, on a prototype, 2026-12-31.
- **River's pill dodges.** It keeps clear of the text being written and moves by fading, never across the screen; a home at the top and
  a gliding move were shown and not picked. The engine is named only when it is the backup. The user, on a prototype, 2026-12-29.
- **The dock hop is allowed to bounce.** An exception to P4's overshoot rule for Apple parity, and the user can switch it off.
- **App icons carry their app's own colour, and one part gives the light.** Pane Voice replaced the greys-only Graphite tiles.
  Flat marks were "a bit minimalistic"; the detailed One voice drawings were picked over Hung (objects on a rail) and Engraved.
  Colour stays inside the icon: the shell's own surfaces and symbols are still ink (P8, P11). The user, 2026-12-24.
- **Settings is a menu at a window's size.** The user called it "a random stock GNOME window" beside the rest, 2027-01-01, and picked
  "Menu" on a prototype: the menus' card, hairlines, outline signs, switches and knobless sliders, no boxes. "Stage", with an icon rail
  and large serif readings, was rejected whole, so page titles here are SF Pro, over "page titles" in the Tacet ruling above; only
  About's name keeps the serif. Seen live, the user had the lines between a page's sections removed, then the gaps they left, and the Wi-Fi switch moved from
  the title back to the rows, where all switches line up. The gallery and the wallpaper picker still have the old ground, not yet ruled on.

## Sources we borrow from

- **Apple HIG:** clarity, deference, depth; hierarchy, harmony, consistency.
- **Material 3:** colour roles, state layers.
- **Fluent:** motion as orientation.
- **GNOME HIG:** keyboard-first, desktop conventions.
- **WCAG 2.2:** 4.5:1 contrast for text, 3:1 for icons and controls, 24px targets.
- **Nielsen:** 0.1s / 1s / 10s response limits.
- ***Refactoring UI*:** hierarchy before colour.

When a source contradicts a precedent, the precedent wins until the user rules otherwise.
