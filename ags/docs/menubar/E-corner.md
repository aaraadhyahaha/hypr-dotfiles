# Brief E: clock, notifications, Control Center, active-only items, settings (after A and B)

Read `CONTRACT.md`, `types.ts`, `modules/{DateMenu,Clock,Privacy,Recording}.tsx`, `quicksettings/{QuickSettings.tsx,cc.ts}`, `common/{modules.tsx,glassPopover.ts}`, `widget/toasts/Toasts.tsx`, `widget/pomodoropill/PomodoroPill.tsx`, `widget/media/Media.tsx`, and `settings/pages/dock.ts` as a model page. Cap: 90 tool calls.

You may also change those files, `app.ts` (the `toggle-*` handlers), `service/prefs*.ts` and `widget/settings/pages*`. With `MENUBAR.enabled` off, everything must look and act as it does today.

## Build
- **Panels, not popovers.** `ModulePopover` and the Control Center's popover are content plus a popover around it. Split each so the same content can be a `Panel` in the menu host. As a panel it appears whole, in place, with no slide or fade: hold it back only until its glass is inked, and measure how many frames that takes. Glass in the full-screen host has to line up with the wallpaper behind it: check it against a picture with detail.
- `corner.ts`: privacy, recording (a press stops it), Pomodoro and media only while active; the Control Center (its icon is the prototype's SVG path, drawn in the ink) and `Fri 24 Dec  14:05`, both 13px with tabular digits.
- `toggle-cc`, `toggle-power` and `toggle-datemenu` open the panels on the focused monitor.
- Toasts drop at the right, under the clock, with their right edge on the clock's. Nothing drops while the notification center is open, as today.
- Settings, Menu Bar page: show Bluetooth, sound, battery percentage, CPU and memory (off by default), and date. The prefs file stays flat. Titles use it through `visible`.

## Done when
Tests pass. In the lab: sliding from Wi-Fi to the Control Center to the clock switches like any menu, a button in a panel works, Escape goes back a page and then closes, toasts land at the right, and with the flag off the old bar still works. Never press power, radio or caffeine controls there.
