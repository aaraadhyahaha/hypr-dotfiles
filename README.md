<div align="center">

# hypr-dotfiles

**A calm, glassy Hyprland desktop with a shell written from scratch.**

Hyprland (Lua config) · AGS v3 + GTK4 · matugen · kitty · fish

<img src=".github/assets/desktop.webp" alt="The desktop: Liquid Glass bar and desktop widgets over a layered wallpaper" width="100%">

</div>

> [!NOTE]
> Every screenshot comes from a throwaway demo session. The user, files, networks, devices,
> notifications, music and wallpapers in them are all made up.

## Highlights

- **Liquid Glass bar.** A native GLSL shader that refracts the wallpaper behind each pill.
- **One shell for everything.** Bar, control center, launcher, notifications, OSD, overview,
  screenshots, clipboard, wallpaper picker and desktop widgets, all in TypeScript.
- **Colours follow the wallpaper.** One pick re-themes the shell, terminal, prompt, lock screen,
  GTK and Qt, in dark or light.
- **Quiet motion.** Shared motion tokens, and Hyprland animations tuned to match.

## Tour

### Windows

Dwindle tiling with soft blur. `Super + V` floats a window into free space and remembers its
size and position per app.

<img src=".github/assets/tiled.webp" alt="Files, fastfetch and btop tiled" width="100%">

### Panels and popovers

Control center, focus timer with history heatmap, Wi-Fi, Bluetooth, media, system monitor,
battery (power profile, charge limit, health) and the power menu.

<img src=".github/assets/popovers.webp" alt="Collage of the shell's popovers" width="100%">

### Launcher, search and clipboard

<table>
<tr>
<td width="50%"><img src=".github/assets/launcher.webp" alt="App launcher"><br><sub><b>Launcher</b> · <code>Super + Space</code></sub></td>
<td width="50%"><img src=".github/assets/files.webp" alt="Fuzzy file search"><br><sub><b>File search</b> · <code>Super + Shift + F</code></sub></td>
</tr>
<tr>
<td><img src=".github/assets/clipboard.webp" alt="Clipboard history"><br><sub><b>Clipboard history</b> · <code>Super + Shift + V</code></sub></td>
<td><img src=".github/assets/wallpapers.webp" alt="Wallpaper picker"><br><sub><b>Wallpaper picker</b> · <code>Super + W</code></sub></td>
</tr>
</table>

The launcher also does more than apps:

| Type | To |
|---|---|
| `=` | calculate |
| `:` | pick an emoji (`Super + .`) |
| `>` | run a shell command |
| `?` | search the web |
| `/` | search files, with previews |
| `timer 10m`, `vol 30`, `wifi off`, `dark`, `focus 25` | run a quick action |

### Overview, notifications and calendar

<table>
<tr>
<td width="50%"><img src=".github/assets/overview.webp" alt="Workspace overview"><br><sub><b>Overview</b> with live window previews · <code>Super + Tab</code></sub></td>
<td width="50%"><img src=".github/assets/datemenu.webp" alt="Notification center and calendar"><br><sub><b>Notification center</b> and calendar</sub></td>
</tr>
<tr>
<td><img src=".github/assets/toasts.webp" alt="Notification popups"><br><sub><b>Notification popups</b></sub></td>
<td><img src=".github/assets/shotmenu.webp" alt="Screenshot toolbar"><br><sub><b>Screenshot and screen recording</b> · <code>Print</code></sub></td>
</tr>
<tr>
<td><img src=".github/assets/widgets.webp" alt="Desktop widget gallery"><br><sub><b>Desktop widgets</b>: edit mode and gallery · <code>Super + G</code></sub></td>
<td><img src=".github/assets/lock.webp" alt="Lock screen"><br><sub><b>Lock screen</b> · <code>Super + L</code></sub></td>
</tr>
</table>

Desktop widgets: clock, calendar, system graphs, sticky note, goal picture, countdown and a
Motion task list.

### Theming

The same desktop on four wallpapers. Nothing was hand-picked: [matugen](https://github.com/InioX/matugen)
derives each palette.

<table>
<tr>
<td width="50%"><img src=".github/assets/theme-tide.webp" alt="Light theme, blue"></td>
<td width="50%"><img src=".github/assets/theme-sage.webp" alt="Light theme, sage"></td>
</tr>
<tr>
<td><img src=".github/assets/theme-midnight.webp" alt="Dark theme, teal"></td>
<td><img src=".github/assets/theme-ember.webp" alt="Dark theme, ember"></td>
</tr>
</table>

## Keybinds

| Keys | Action |
|---|---|
| `Super + Q` / `C` | open kitty / close window |
| `Super + E` | files (Yazi) |
| `Super + V` / `P` / `J` | float / pseudo-tile / toggle split |
| `Super + arrows` | move focus |
| `Super + Ctrl + arrows` | resize window |
| `Super + 1…0` | switch workspace (add `Shift` to move the window) |
| `Super + S` | scratchpad (add `Shift` to send a window there) |
| `Super + Space` / `.` | launcher / emoji |
| `Super + Shift + F` / `V` | file search / clipboard |
| `Super + W` / `G` / `Tab` | wallpapers / desktop widgets / overview |
| `Print` / `Shift + Print` | screenshot toolbar / full screenshot |
| `Super + L` / `M` | lock / exit Hyprland |
| `Super + Shift + R` | restart the shell |
| 3-finger swipe | switch workspace |

## Install

This is a personal setup built for Arch Linux on a laptop (tested with Hyprland 0.57), not a
one-click installer. Read before copying.

### 1. Dependencies

```sh
# desktop and theming
sudo pacman -S hyprland hypridle hyprlock hyprsunset awww matugen kitty \
  adw-gtk-theme qt5ct qt6ct ttf-jetbrains-mono-nerd

# services and tools the shell calls
sudo pacman -S networkmanager network-manager-applet bluez upower power-profiles-daemon \
  wireplumber polkit-kde-agent cliphist wl-clipboard grim wf-recorder imagemagick fd fzf \
  libqalculate brightnessctl playerctl libpulse libsecret libnotify nautilus yazi ripgrep resvg

# shell
sudo pacman -S fish starship zoxide eza bat

# AGS v3 and the Astal libraries (AUR)
yay -S aylurs-gtk-shell-git libastal-4-git libastal-io-git libastal-apps-git \
  libastal-battery-git libastal-bluetooth-git libastal-hyprland-git libastal-mpris-git \
  libastal-network-git libastal-notifd-git libastal-tray-git libastal-wireplumber-git
```

### 2. Copy the config

The repository root maps to `~/.config`.

```sh
git clone https://github.com/aaraadhyahaha/hypr-dotfiles
cd hypr-dotfiles

# back up anything you already have in these folders first: same-named files are overwritten
cp -r ags hypr kitty fish matugen qt5ct qt6ct environment.d fontconfig yazi ~/.config/

# Files (Yazi in its own window): plugins, launcher entry, default for folders
ya pkg install
mkdir -p ~/.local/share/applications
ln -s ~/.config/yazi/applications/yazi-files.desktop ~/.local/share/applications/
xdg-mime default yazi-files.desktop inode/directory

# Charter with its descent fixed; fontconfig/conf.d/20-charter-fixed.conf hides the packaged one
mkdir -p ~/.local/share/fonts
cp -r ~/.config/fontconfig/fonts/charter-fixed ~/.local/share/fonts/
fc-cache -f
```

### 3. Launcher wrapper and Liquid Glass

```sh
# AGS wrapper: sets the blur and font variables. ~/.local/bin must come before /usr/bin in PATH.
install -Dm755 ~/.config/ags/native/glass/ags-launcher.sh ~/.local/bin/ags

# optional: the glass shader (needs meson, cargo and GTK 4.24+)
~/.config/ags/native/glass/rebuild.sh
```

Without the shader the bar falls back to a regular blurred material.

### 4. First run

1. Edit [`hypr/conf/monitors.lua`](hypr/conf/monitors.lua) for your display. It targets `eDP-1`
   at 1.5×.
2. In `~/.config/qt6ct/qt6ct.conf`, change the absolute home path to yours.
3. Put some images in `~/Pictures/Wallpapers`.
4. Log in to Hyprland, open a terminal with `Super + Q` and run:

   ```sh
   ~/.config/hypr/scripts/wallpaper-set.sh ~/Pictures/Wallpapers/your-image.jpg
   ```

   This generates the colour files, which are not in the repo. The shell cannot start without them.

## Make it yours

Some things shown or referenced here are not part of this repository:

| Piece | Without it |
|---|---|
| **Pane** icon theme and symbol fonts (the screenshots show its predecessor, Inlay) | symbols fall back to Material Symbols Rounded; set your app icon theme in `hypr/scripts/theme-apply.sh` |
| **SF Pro** fonts (Apple) | falls back to your sans-serif |
| **MacTahoe** cursors | change it in `hypr/conf/env.lua` and `autostart.lua` |
| `slate`, a separate todo overlay on `Super + T` | remove that bind from `hypr/conf/binds.lua` |
| **Motion**, a self-hosted task app | the Motion widget stays signed out (`ags/scripts/motion-login.sh`) |

## Layout

```
ags/          the shell: widget/, service/, styles/, native/glass/
hypr/         Hyprland Lua config, idle config and theme scripts
matugen/      colour templates for everything themed
kitty/ fish/  terminal and shell
```

Working on the shell? [`ags/FEATURE_MAP.md`](ags/FEATURE_MAP.md) maps every feature to its files,
and [`ags/DESIGN.md`](ags/DESIGN.md) holds the visual rules. Tests run with `npm test` inside `ags/`.
