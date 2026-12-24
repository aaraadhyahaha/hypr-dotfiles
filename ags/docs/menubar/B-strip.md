# Brief B: the bar strip

Read `CONTRACT.md`, `types.ts`, the prototype's `app.js` (`paintWall`, `drawBar`) and `style.css`, then `widget/bar/Bar.tsx`, `barReady.ts`, `modules/Workspaces.tsx`, `glass/backdrop.ts`. Cap: 70 tool calls.

## Build
- `MenuBar.tsx`: the `menubar` window (visibility from `focusMode`, layer from `onDesk`, `editing`, `reportBar`, as `Bar.tsx` does), left titles, a gap, pips, right titles. It makes each `Title` a full-height box (`.mb-title` plus its `look`), hands every slot to the host with `setTitles`, adds scroll and middle-click, and puts `.open` on the one in `host.openId`.
- Titles reach the top edge and both corners: the logo's and the clock's hit areas include the corner pixels. When the left side runs out of room, menu titles drop from the end; the right side never shrinks.
- `Pips.tsx`: the old `Workspaces` behaviour (urgent, scratchpad, scroll, click), drawn as the prototype's pips and with no transition. Move the shared state into a plain module you own; leave the old file working.
- `shade.ts` + `shadeModel.ts` (tested): the thinnest black alpha that gives white 4.5:1 everywhere behind the bar, from 24 column means of the top 28px, as `paintWall`. Read those rows from the `.glw` file `watchBackdrop` prepares (`GLW1`, u32le width, u32le height, RGBA8 rows, physical px), not by decoding the picture again. Without a wallpaper use a safe default.
- The shade's gradient is the prototype's. It is its own window, hidden in focus mode; an empty input region needs a redraw to be sent and has to be set again on resize.
- Glass panels learn of a new wallpaper from the old bar only (`backdropListeners` in `glass/glass.ts`). You may add one exported function there that fires them, and call it when the wallpaper changes.
- `request.ts`: `toggle` (opens the app title by keys, else the logo; closes if open), `open <id>`, `close`, `state` (JSON: open id, title ids with their x and width, shade alpha). They act on the focused monitor's bar.
- `_menubar.scss`: titles, highlight, pips, `.mb-num` (tabular digits), `.icon` at 17px. Title content comes from C, D and E as labels, `Icon` and small boxes; style those by class here: `.mb-dot` (the 8px recording dot), `.mb-pct` (4 characters, right-aligned), `.mb-low` (warning ink).

## Done when
Tests pass. In the lab with stand-in titles (kept out of the repo): 28px tall, matches the prototype side by side at scales 1, 1.25 and 1.5, readable on a light and a dark wallpaper, and the idle bar draws no frames. The pips follow workspace changes.
