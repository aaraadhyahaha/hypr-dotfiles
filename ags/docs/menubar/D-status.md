# Brief D: sound, Bluetooth, Wi-Fi, battery and tray menus (after A and B)

Read `CONTRACT.md`, `types.ts`, `STATUS` in the prototype's `menus.js`, then `widget/common/icons.ts`, `quicksettings/{audio,bluetooth,wifi}.ts` and their panels, `modules/{Battery,BatteryPanel,Tray}.tsx`, `modules/trayMenu.ts`. Cap: 70 tool calls.

## Build
- `system.ts`: `statusTitles(host)`. Icons from `icons.ts`; the battery has its percentage in `.mb-pct`, and `.mb-low` at 20% and under. Missing hardware: `visible` false. Sound keeps scroll to change the volume and middle-click to mute.
- **Sound:** slider, outputs, Sound Settings…. **Bluetooth:** switch, paired devices with their battery, settings; picking one connects or disconnects it. **Wi-Fi:** switch, known networks, "Other Networks" submenu, settings. A secured network that isn't saved opens the Wi-Fi settings page, which asks for the password. **Battery:** source and time left, power mode, charge limit, settings.
- Scan only while the menu is open, as the panels do. `wantScan` takes `"cc" | "settings"`: ask for a `"menu"` owner in your report if you need it, and use `"cc"` until then.
- Reuse the existing helpers and state; don't copy them. Move a small one into a plain `.ts` only if it can't be imported, and leave the old panels working.
- `tray.ts`: one title per item, same `HIDDEN` list and icon as today. A press opens the app's menu; an item without one is activated. Read dbusmenu as `trayMenu.ts` does, but give submenus as `sub` with `onSub`, not as pages. Put the reading in a new `trayRows.ts`.

## Done when
Tests cover new pure logic. In the lab every menu opens with real data and live changes show while it is open (volume from `wpctl` isn't reachable there: say what you couldn't check). Never toggle a radio, device, profile or limit there.
