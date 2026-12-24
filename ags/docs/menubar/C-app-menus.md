# Brief C: logo, app and Window menus (after A and B)

Read `CONTRACT.md`, `types.ts`, the prototype's `menus.js`, `widget/bar/modules/WindowTitle.tsx`, `service/hypr.ts`, `hypr/conf/binds.lua` and `shell.lua`. Cap: 80 tool calls.

## Build
- `index.ts`: `leftTitles(host)`. Focus goes to the host while a menu is open, and Hyprland may then report no window: keep the last window until the menu closes, and send to that window's address. No window at all: only the logo.
- `appMenuModel.ts` (pure, tested): which menus an app gets, from its class and title. Curated: Zen, Chrome, Firefox, kitty, Yazi (kitty class `yazi-files`, or a kitty whose title starts with `Yazi:`), VS Code, Zed, Obsidian. Others: the app's name and Window. Also `C S T` → `mods` and `key` for `send_shortcut`, tested for every shortcut in the tables.
- `logoMenu.ts`, `windowMenu.ts`: contents and wording from `menus.js`. Minimize is `dock minimize` and Hide is `dock hide-app` (`widget/dock/debug.ts` has the functions; call them, don't spawn `ags`). Lock, launcher, wallpapers, settings and overview are existing functions. Sleep, Restart, Shut Down and Log Out go through `service/power.ts`; those with "…" open the power page, which confirms. "Force Quit…" lists the open apps to pick from in a submenu. Recent Files from GTK's recent manager, 10 at most.
- "About This Computer" and "About <app>" have no window to open yet: dimmed, and say so in the report.

## Shortcuts must be true
Check each against the user's real config where there is one (`~/.config/kitty`, `~/.config/yazi`, Zen's keyboard file, VS Code and Zed keymaps: read only) and fix the table to match. In the lab try kitty's and Yazi's. Browsers and mail apps must not be launched there: list what you could not try.

## Done when
Tests pass; in the lab, kitty and an app without curated menus show the right titles, switching windows changes them without a flicker, and picked items reach the right window.
