# Menu bar: contract for the build

A flat macOS-style bar replaces the glass pills, on branch `menubar`. Every brief assumes this page.

**The spec is `~/Projects/menubar-prototype`** (the user approved it: "exactly how I had wanted it to be"):
`style.css` for sizes and colours, `app.js` for pointer, key and submenu rules, `menus.js` for contents and wording.
Do not redesign. Where the shell can't do what the prototype does, do the nearest thing and say so in your report.

## Rulings that are not up for change
- White ink only on the bar, never black. A dark shade behind the bar balances light wallpapers.
- Menus are always dark. Selection is a neutral white lift. Colour only for a warning.
- **Nothing on the bar or opened from it animates**: no transition, slide, fade, blink, droplet or pulse.
- A title gets no hover effect; only an open one has the rounded highlight.
- Shortcuts are symbols (⌃ ⇧ ⌥ ⌘), "…" when more input is needed, unavailable rows dimmed and never hidden.
- Digits are tabular and never move their neighbours.

## Pieces and owners
| Files | Owner |
| --- | --- |
| `widget/bar/menu/` (not `types.ts`), `styles/_barmenu.scss` | A, menu engine |
| `widget/bar/menubar/` (not `config.ts`), `styles/_menubar.scss` | B, bar strip |
| `widget/bar/menus/` | C, app menus |
| `widget/bar/status/system.ts`, `tray.ts` and new files beside them | D, status menus |
| `widget/bar/status/corner.ts` and new files beside it, plus what E's brief lists | E, corner |
| `types.ts`, `config.ts`, `status/index.ts`, `_tokens.scss`, `app.ts`, `Bar.tsx`, `hypr/`, docs, `FEATURE_MAP.md` | the lead |

Write only in your own files. If the contract or another owner's file has to change, don't change it: work round it,
and put the exact change you want in your report. `$mb-*` tokens and `MENUBAR` hold every number; add no hex or raw rgba.

## Surfaces (Astal layer windows, one set per monitor)
| Namespace | What | Layer | Zone |
| --- | --- | --- | --- |
| `menubar` (window `name="bar"`) | the strip, exactly 28px tall | TOP, BOTTOM on the Desk | EXCLUSIVE |
| `menubar-host` | full screen, transparent; every menu is a widget in it, and it catches outside clicks | TOP | IGNORE |
| `menubar-shade` | the wallpaper shade, 52px, empty input region | BOTTOM | IGNORE |

`hypr/conf/shell.lua` already gives them `no_anim`, puts the bar above the host (`order = -1`) and the host above the dock and blurs only the menus.
The window must stay named `bar` and 28px tall: `topZone` in `glass/glass.ts` reads its height.

## Proven in the lab, don't rediscover
The working probe is `~/.claude/plans/menubar-refs/probe-host.js`.
- **No Gtk.Popover for menus.** An autohide popover swallows the pointer, and Hyprland fades a closing popup even with `no_anim`.
- **Take the keyboard on button release, never on press.** `Keymode.EXCLUSIVE` during a press makes Hyprland end the held button, which kills press-drag-release.
- While a button is held, the window it was pressed in gets all motion, outside itself too. Hit-test titles and rows from
  coordinates, not enter events. Bar and host share an origin.
- **Ignore motion whose coordinates did not change:** GTK repeats the last position after a key press.
- `hyprctl dispatch 'hl.dsp.send_shortcut({ mods = "CTRL", key = "G", window = "address:0x…" })'` reaches an app without focus.

## Interfaces
`widget/bar/menu/types.ts` is the contract; read its comments. Title ids: `logo`, `app`, `menu:<name>`, `window`,
`privacy`, `recording`, `pomodoro`, `media`, `tray:<item id>`, `sound`, `bluetooth`, `wifi`, `battery`, `cc`, `clock`.
Right side, left to right: pips · active-only items · tray · sound · Bluetooth · Wi-Fi · battery · Control Center · clock.

## From the strip (B, done)
- Content goes in a `.lift` box inside `.mb-title`; the highlight is on `.lift`. 6px between a title's children.
- The logo label needs class `glyph`. A `.mb-pct` label needs `xalign={1}`. Digits: `.mb-num`. Icons: `Icon` (Pane Symbols, 17px).
- A name missing from Pane Symbols draws nothing: check each bar icon on a screenshot. Menu rows use Material Symbols.
- `ags request menubar state` gives the open title and every title's x and width: use it to aim the lab's pointer.

## From the engine (A, done)
- `act` runs after the menu is gone and Hyprland has given the keyboard back to the app.
- `rows()` may be called often: it must be cheap, and must not have effects. `watch` calls are merged into one read a frame.
- A menu never gets narrower while open. Give rows with changing text a stable `id`.
- `.mb-speck` is needed: an empty GTK window isn't repainted. Don't remove it.
- Strip and engine were run together in the lab: click, slide, pick, corner pixel, keys, outside press.

## Working in this checkout
- Worktree `~/Projects/config-menubar` (`ags/` and `hypr/`), branch `menubar`. **Never touch `~/.config`**: the user's live shell runs from it.
- Don't commit, stash, switch branch or run formatters over files you don't own: others work here at the same time.
- Style: no semicolons, 2 spaces, short comments that say why. Pure logic in `*Model.ts` with `*.test.ts` beside it.
- `node --test <file>` for one test. Types: `node_modules/.bin/tsc --noEmit -p . | grep '^widget/bar/<yours>'` must print nothing.
- Don't read `@girs/`, `node_modules/`, or `FEATURE_MAP.md`, `DESIGN.md`, `PRINCIPLES.md` whole; grep them.

## The lab (`scripts/dock-lab/README.md`, read it first)
- There is one lab for everybody. If `start.sh` says it is already running and you didn't start it, someone else has it:
  wait with `until scripts/dock-lab/start.sh; do sleep 20; done` in the background. Never stop a lab you didn't start.
- Do the code, tests and types first, then take the lab once, and `stop.sh` as soon as you are done.
- Use this worktree's scripts, by their full path, or you test the wrong checkout. Never run `ags` or `hyprctl` without the lab's `env.sh`.
- The lab shares the real network, Bluetooth, brightness and power: never toggle or pick those there. Look only.
- `/tmp/claude-1000/s/657703693232/scratchpad/int-lab/run.sh` is a working lab script (pointer, keys, state, screenshots): copy its shape.
- Keep commands short: one lab script of about a minute, with every check in it, and fixed sleeps no longer than needed.
- **Never send keys or clicks while Settings or a Control Center page is open.** A lab run cut the user's real Wi-Fi and Bluetooth that way.
- Screenshots go to your own folder under the session's scratchpad. Look at them yourself, zoomed in, against the prototype.

## Report (at most 25 lines)
What works and how you checked it, what doesn't, what you did not test, contract changes you want, anything surprising. No code dumps.
