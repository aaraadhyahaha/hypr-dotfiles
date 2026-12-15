# UI review brief: `cc` (Control Center, `widget/bar/quicksettings`)

**Purpose:** reach radios, toggles, sound, brightness and the player from the bar, without opening a settings app.

**Primary task:** change one thing and leave (toggle Wi-Fi/Bluetooth/DND, set volume or brightness, skip a track).
Keyboard path (P7): IPC `toggle-cc` → Tab to the control → Enter/arrows → Esc. No Hyprland keybind calls
`toggle-cc` yet.

**Request (2026-12-15):** "completely revamp the entire control center to be modern", with macOS Tahoe
Control Center references. This is an identity-level change: layout and material directions are shown as shots
and the user picks.

## References (`refs/`, macOS Tahoe 26)

1. `tahoe-variants.png`: dark and light. Glass modules on a 4-column grid: wide Wi-Fi/Bluetooth/AirDrop
   capsules with a round icon well, a square media module, round single toggles, full-width Display and Sound
   modules with a title over a thin slider, "Edit Controls" under the stack. On = white capsule or white well.
2. `tahoe-clear.png`: clear glass, no backing panel, each module floats with its own lit rim; a row of four
   round buttons at the bottom; on = white circle with an accent glyph.
3. `tahoe-over-widget.png`: the same stack over another window: modules blur what is behind them.

What they share: one grid, two shapes (capsule/circle and large rounded card), monochrome at rest with one
on-state look, no header, no system stats, generous size and very little text.

## States matrix (P10)

| State | Covered by recipe shot |
|---|---|
| open motion | `open.strip.png` |
| close motion | `close.strip.png` |
| rest, no player | `rest` |
| media playing, cover + long title | `media` |
| media, no cover art | `media-noart` |
| on / off toggles | `rest` (mirrors the lab's and the system's state) |
| hover (round button, capsule text, toggle that is on) | `hover-tile`, `hover-half`, `hover-on` |
| pressed | not covered (a press on a toggle acts on the real system) |
| off / on capsule (DND only: the lab owns that setting) | `dnd-off`, `dnd-on` |
| keyboard focus | `focus` |
| Wi-Fi panel (many; rescans silently on show, "Searching…" only when the list is empty) | `panel-wifi` |
| Bluetooth panel | `panel-bt` |
| Audio panel (outputs, inputs, apps) | `panel-audio` |
| over the user's desktop widgets (tinted), full glass for comparison | recipe `cc-widget`: `tinted`, `full` |
| over a window | `over-window` |
| empty panel (no networks/devices) | not covered (mirrors real hardware) |
| error (wrong Wi-Fi password) | not covered (needs a real connection attempt) |
| no backlight / no battery | not covered (this laptop has both) |
| light + dark, scale 1 + 1.5 | run matrix |
