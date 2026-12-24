# Brief A: the menu engine (high effort)

Read `CONTRACT.md`, `widget/bar/menu/types.ts`, the prototype's `app.js` + `style.css`, and the probe. Cap: 90 tool calls, 12 lab minutes at a time.

## Build
- `engine.ts`: `createMenuHost(monitor)`, replacing the stub. The host window, titles, tracking, keys, submenus, panels, `openId`.
- `view.ts`: draws `Row[]` as widgets. `menuTrackModel.ts` (pure, tested): hit test, the aim triangle, next row by key, type-to-select, menu and submenu placement, press/drag/release decisions.
- `keys.ts` (pure, tested): `keyText("C S T")` → `⌃ ⇧ T`. C reuses this file's parsing.
- `styles/_barmenu.scss`: `.mb-menu`, `.mb-row` with `.sel` / `.off`, hairline, label, head, note, switch, slider, from the prototype's `.m` rules. Row icons are "Material Symbols Rounded" at 16px, as in the prototype.

## Behaviour (the prototype's `app.js` is exact)
- Press opens and a second press closes. Sliding along titles switches in one frame, with the button up or held. Release on a row picks it; release away from any menu after a drag closes; release on the title it opened from leaves it open. Any mouse button does the same.
- A press outside closes. It also has to reach nothing below: one click to close, as on macOS.
- ←/→ change title and skip hidden ones and those without `opens`; ↑/↓ skip dimmed rows and wrap; Home, End, Enter, Escape, typing. `open(id, "keys")` takes the keyboard at once and selects the first row.
- A submenu opens on hover or →, flips to the other side when there is no room, and survives the diagonal move.
- Picking closes the menu first; `act` runs once the host is hidden and the keyboard is back with the app.
- A title without `opens` runs `press`; sliding over it changes nothing.
- `watch` re-reads rows: keep the selection and an open submenu by row id, and redraw only if something differs. Don't rebuild under a slider being dragged. A menu whose `rows()` is empty appears when rows come.
- Menus taller than the screen scroll: wheel, and following the keyboard.
- `Panel`: right- or left-aligned under its title, kept on screen. The engine leaves pointer and keys inside it alone, except Escape and `onKey`; its titles still switch by sliding.
- Close on focus mode (`service/focusMode`), and when the open title goes away. Two monitors: opening on one closes the other.

## Done when
Tests pass for the model and keys. In the lab, a throwaway test strip (kept out of the repo) shows: open, switch, drag-pick, submenu diagonal, keys, a panel with a button in it. Input to screen is one frame, at most two, measured as the probe does. Crisp at scales 1, 1.25 and 1.5, and blur stays inside the menu's rounded corners.
