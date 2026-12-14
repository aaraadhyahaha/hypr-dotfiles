# UI review brief: `launcher`

**Purpose:** one keyboard-first field to open apps, run quick actions (volume, timers, toggles), calculate,
pick emoji, run shell commands, search the web and find files.

**Primary task:** open an app. Keyboard path (P7): Super (IPC `toggle-launcher`) → type 1–3 letters →
the best match is already selected → Enter. Secondary: ↑/↓ to move, Shift+Enter / Alt+Enter for a row's
alt/extra action, Esc to close, Backspace on an empty field drops a mode tab.

## References (`refs/`)

1. `1-raycast-dark.png` (Raycast): dark, flat one-line rows, single-line app names with icons, keycap
   shortcut hints on the right, a quiet footer bar naming the actions of the selected row (Select ↵,
   Search ⌘↵, Translate ⇧↵), a thin divider under the field, selection is a soft filled row.
2. `2-spotlight-sections.png` (macOS Spotlight): large search text, a top hit card, then section headers
   (Suggestions, Folders) with a "Show More" affordance; two-line rows for files (name + kind · date).
3. `3-spotlight-light-twoline.png` (Spotlight/Shortcuts, light): big rounded panel, inline autocomplete
   ghost text in the field ("ar — Make Archive"), two-line rows (title + source), quiet right-hand hint
   chips, selection a soft tint over a light, wallpaper-tinted panel.

What the user likes across them (to confirm, not assumed): calm flat rows, a field that leads, the
selected row's actions made visible (keycaps/footer), and a panel that reads well on light and dark.

## States matrix (P10)

| State | Covered by recipe shot |
|---|---|
| open motion | `open.strip.png` |
| close motion | `close.strip.png` |
| rest (empty query, default list) | `rest` |
| hover (pointer over a non-selected row) | `hover` |
| pressed | not covered (pointer press launches an app) |
| selected (moved with ↓) | `selected` |
| many results | `results` |
| one result (+ fallback) | `one` |
| overflow (selection scrolled past the visible list) | `overflow` |
| empty (no match) | `empty` |
| long text in the field | `long-query` |
| calc result | `calc` |
| calc error | `calc-error` |
| quick action with outcome preview (level meter) | `action` |
| mode tab: emoji `:` | `mode-emoji` |
| mode tab: shell `>` | `mode-shell` |
| files mode `/` (wide, preview pane), no recent files | `files` |
| files mode with a query and a previewed file | `files-query` |
| loading (files index building) | not covered (index already built in the lab) |
| disabled | n/a (launcher has no disabled rows) |
| light + dark wallpaper/mode, scale 1 + 1.5 | run matrix: indigo_garden + pastel_layers × dark + light × 1, 1.5 |
