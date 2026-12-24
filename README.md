<div align="center">

# Tacet

**A calm Hyprland desktop, with a shell written from scratch.**

*Tacet*: in sheet music, the instruction to stay silent.

Hyprland (Lua config) · AGS v3 + GTK4 · TypeScript · matugen · kitty · fish

<img src=".github/assets/desktop.webp" alt="The desktop: a flat menu bar, frosted widgets and a dock over a silk gradient wallpaper" width="100%">

[Tour](#tour) · [Keybinds](#keybinds) · [Install](#install) · [Not included](#not-included) · [Development](#development)

</div>

> [!NOTE]
> Every screenshot comes from a throwaway demo session. The files, networks, devices, readings,
> notifications, music and wallpapers in them are all made up.

## Highlights

- **One shell for everything.** Menu bar, dock, launcher, Control Center, Settings, notifications,
  screenshots, desktop widgets, lock screen and password prompts.
- **One ink.** Text and controls are neutral, so the colour comes from your wallpaper. Colour in the
  shell itself is kept for warnings.
- **Start to finish.** The same mark opens into the desktop at login and closes it at shutdown.
- **Motion that explains.** Windows pour into the dock, while the menu bar, launcher and Settings
  open at once. One switch turns all animations off.
- **Keyboard first.** Everything opens from a key, and the menu bar and dock can be driven by arrows.

## Tour

### Menu bar

A logo menu, menus for the app in focus, workspaces, and a status menu for each thing that has one.
The microphone, camera, screen recording and focus timer appear only while they are in use.

<img src=".github/assets/menus.webp" alt="Six menus: logo, Window, Wi-Fi, media player, focus timer and Control Center" width="100%">

### Dock

Magnification, badges, window previews, folder stacks, Trash, and per-app sound with mute. Drag to
reorder, drop files on an app, or assign an app to a workspace. It moves out of the way of windows,
and `Super + H` minimizes into it with a genie effect.

<img src=".github/assets/dock.webp" alt="The dock, magnified under the pointer, with notification badges" width="100%">

### Launcher

Apps, files, actions and the clipboard in one field. It forgives typos and learns what you pick.

<table>
<tr>
<td width="50%"><img src=".github/assets/launcher.webp" alt="Launcher results: a top hit, apps and actions"><br><sub><b>Everything</b> · <code>Super + Space</code></sub></td>
<td width="50%"><img src=".github/assets/files.webp" alt="File search with an image preview"><br><sub><b>Files</b>, with previews · <code>Super + Shift + F</code></sub></td>
</tr>
<tr>
<td><img src=".github/assets/clipboard.webp" alt="Clipboard history with a preview"><br><sub><b>Clipboard history</b> · <code>Super + Shift + V</code></sub></td>
<td><img src=".github/assets/stack.webp" alt="The Downloads folder opened from the dock"><br><sub><b>Folder stack</b>, from the dock</sub></td>
</tr>
</table>

| Type | To |
|---|---|
| `=` | calculate, with units |
| `:` | pick an emoji (`Super + .`) |
| `>` | run a shell command |
| `/` | search files |
| `,` | search PDFs only (`Super + O`) |
| `timer 10m tea`, `vol 30`, `wifi off`, `dark`, `focus 25` | run an action |

### Windows

Dwindle tiling with soft blur. `Super + V` floats a window into free space and remembers its size and
place for each app. `Super + F` hides everything but the windows. `Super + D` opens the Desk: one PDF
beside one browser window, with notifications held back.

<img src=".github/assets/tiled.webp" alt="Yazi, a code file and the terminal greeting, tiled" width="100%">

### Lock screen and session

The lock screen is a program of its own, with hyprlock as the fallback. Shutting down asks your apps
to close first, waits for unsaved work, and never forces them on its own.

<img src=".github/assets/lock.webp" alt="Lock screen with a large serif clock and a password field" width="100%">

### Everything else

<table>
<tr>
<td width="50%"><img src=".github/assets/settings.webp" alt="The Settings app on its Dock page"><br><sub><b>Settings</b>: twelve pages with live search · <code>Super + ,</code></sub></td>
<td width="50%"><img src=".github/assets/datemenu.webp" alt="Notification center beside a calendar"><br><sub><b>Notifications and calendar</b> · <code>Super + N</code></sub></td>
</tr>
<tr>
<td><img src=".github/assets/widgets.webp" alt="Desktop widget gallery"><br><sub><b>Desktop widgets</b>: edit mode and gallery · <code>Super + G</code></sub></td>
<td><img src=".github/assets/wallpapers.webp" alt="Wallpaper picker"><br><sub><b>Wallpaper picker</b> · <code>Super + W</code></sub></td>
</tr>
<tr>
<td><img src=".github/assets/shotmenu.webp" alt="Region selection with the capture toolbar"><br><sub><b>Screenshots and screen recording</b> · <code>Print</code></sub></td>
<td><img src=".github/assets/auth.webp" alt="Administrator password prompt"><br><sub><b>Admin password prompt</b>, saying what is asked</sub></td>
</tr>
</table>

### Light and dark

[matugen](https://github.com/InioX/matugen) tints the surfaces from the wallpaper and themes the shell,
kitty, fish, starship, GTK, Qt and hyprlock together.

<table>
<tr>
<td width="50%"><img src=".github/assets/theme-tide.webp" alt="Light mode on a blue wallpaper"></td>
<td width="50%"><img src=".github/assets/theme-sage.webp" alt="Light mode on a green wallpaper"></td>
</tr>
<tr>
<td><img src=".github/assets/theme-midnight.webp" alt="Dark mode on a teal wallpaper"></td>
<td><img src=".github/assets/theme-ember.webp" alt="Dark mode on an orange wallpaper"></td>
</tr>
</table>

## Keybinds

| Keys | Action |
|---|---|
| **Apps** | |
| `Super + Q` / `E` | terminal / files (Yazi) |
| `Super + Space` / `.` | launcher / emoji |
| `Super + Shift + F` / `V` | find files / clipboard |
| `Super + O` | find a PDF |
| **Shell** | |
| `Super + A` / `N` | Control Center / notifications and calendar |
| `Super + ,` | Settings |
| `Super + W` / `G` | wallpapers / desktop widgets |
| `Super + Shift + M` / `D` | menu bar / dock from the keyboard |
| `Super + Alt + D` | dock auto-hide on or off |
| `Print` / `Shift + Print` | capture toolbar / whole screen |
| `Super + Shift + R` | restart the shell |
| **Windows** | |
| `Super + C` | close |
| `Super + V` / `P` / `J` | float / pseudo-tile / change split |
| `Super + H` / `Shift + H` | minimize window / hide app |
| `Super + F` / `D` | focus mode / the Desk |
| `Super + arrows` | move focus (add `Ctrl` to resize) |
| `Super + drag` | move (left button) or resize (right button) |
| **Workspaces** | |
| `Super + 1…0` | switch (add `Shift` to move the window) |
| `Super + S` | scratchpad (add `Shift` to send a window there) |
| `Super + scroll`, 3-finger swipe | next or previous |
| **Session** | |
| `Super + L` | lock |
| `Super + X` or `M` | power: sleep, log out, restart, shut down |

## Install

> [!WARNING]
> This is one person's setup for an Arch Linux laptop, not an installer. It was built on Hyprland 0.57,
> GTK 4.24 and AGS 3.1. Read the scripts before you run them, and keep another session to log in to.

### 1. Packages

```sh
# desktop and theming
sudo pacman -S hyprland hypridle hyprlock hyprsunset awww matugen kitty \
  adw-gtk-theme qt5ct qt6ct ttf-jetbrains-mono-nerd

# services and tools the shell calls
sudo pacman -S networkmanager network-manager-applet bluez upower power-profiles-daemon \
  pipewire-audio wireplumber libpulse polkit polkit-kde-agent cliphist wl-clipboard grim \
  wf-recorder imagemagick fd fzf libqalculate poppler brightnessctl playerctl libsecret \
  libnotify nautilus yazi ripgrep resvg

# terminal
sudo pacman -S fish starship zoxide eza bat fastfetch

# to build the native parts
sudo pacman -S --needed base-devel meson rust wayland-protocols

# AGS v3 and the Astal libraries (AUR)
yay -S aylurs-gtk-shell-git libastal-4-git libastal-io-git libastal-apps-git \
  libastal-battery-git libastal-bluetooth-git libastal-hyprland-git libastal-mpris-git \
  libastal-network-git libastal-notifd-git libastal-tray-git libastal-wireplumber-git
```

Optional: `satty` to edit screenshots. The Desk opens Papers and Zen Browser; both are set in
`hypr/conf/desk.lua`.

### 2. Config

The root of this repository maps to `~/.config`.

```sh
git clone https://github.com/aaraadhyahaha/hypr-dotfiles
cd hypr-dotfiles

# back up these folders first if you have them: files with the same name are overwritten
cp -r ags hypr kitty fish fastfetch matugen qt5ct qt6ct environment.d fontconfig yazi ~/.config/

# Files (Yazi in its own window): plugins, launcher entry, default for folders
ya pkg install
mkdir -p ~/.local/share/applications
ln -s ~/.config/yazi/applications/yazi-files.desktop ~/.local/share/applications/
xdg-mime default yazi-files.desktop inode/directory

# fonts: Tacet's mark (the logo), and Charter with its descent fixed
# (fontconfig/conf.d/20-charter-fixed.conf hides the packaged Charter)
mkdir -p ~/.local/share/fonts
cp -r ~/.config/fontconfig/fonts/{tacet,charter-fixed} ~/.local/share/fonts/
fc-cache -f
```

Then edit two files:

- `~/.config/hypr/conf/monitors.lua`: your display and scale. The scale picker in Settings is written
  for `eDP-1`.
- `~/.config/qt6ct/qt6ct.conf`: change the absolute home path to yours.

### 3. Native parts

```sh
# AGS wrapper: sets the blur, font and library paths. ~/.local/bin must come before /usr/bin in PATH.
install -Dm755 ~/.config/ags/native/glass/ags-launcher.sh ~/.local/bin/ags

~/.config/ags/native/glass/rebuild.sh    # glass surfaces
~/.config/ags/native/dockfx/rebuild.sh   # the dock's genie and scale effects
~/.config/ags/native/lock/rebuild.sh     # the lock screen
```

Each is optional. Without them you get solid surfaces, no minimize effect, and hyprlock.

### 4. First run

The colour files are generated, not in the repository, and the shell can't start without them. Put some
images in `~/Pictures/Wallpapers` and create the colours **before** the first login, from a TTY:

```sh
wall=~/Pictures/Wallpapers/your-image.jpg
mkdir -p ~/.cache && echo "$wall" > ~/.cache/last_wall
matugen image "$wall" -m dark --source-color-index 0
```

Log in to Hyprland. `Super + W` changes the wallpaper and the colours from then on.

### 5. Login and boot (optional)

These change system files, so read them first. Each one takes `--remove` to undo it.

| Script, run with `sudo` | What it does | Needs |
|---|---|---|
| `ags/native/lock/login/install.sh` | SDDM logs in by itself once per boot, and Tacet's lock screen asks for the password | SDDM and the lock screen from step 3 |
| `ags/native/lock/sddm/install.sh` | SDDM's own screen, seen after a log out, matches the lock screen | the Tacet Serif and SF Pro fonts |
| `ags/native/boot/install.sh` | the mark on black instead of boot text | a unified kernel image, with `linux-lts` as the way back |

## Not included

| Piece | Without it |
|---|---|
| **Tacet Serif**, cut from Newsreader | large numerals and titles use SF Pro Display or your serif |
| **Pane Graphite** icons and symbol font | symbols use Material Symbols Rounded if you install it; set your app icon theme in `hypr/scripts/theme-apply.sh` |
| **SF Pro** (Apple) | your default sans-serif |
| **MacTahoe** cursors | set your own in `hypr/conf/env.lua` and `hypr/conf/autostart.lua` |
| `slate`, a todo overlay on `Super + T` | remove the bind from `hypr/conf/binds.lua` |
| **Motion**, a self-hosted task app | its desktop widget stays signed out |

## Development

```
ags/            the shell
  widget/         one folder per feature
  service/        system state, timers, preferences
  styles/         one SCSS partial per widget
  native/         C and Rust: glass, dock effects, lock screen, boot
hypr/           Hyprland config in Lua, idle config, theme scripts
matugen/        colour templates for everything that is themed
kitty/ fish/ fastfetch/ yazi/   terminal, shell, greeting, files
```

| Read | For |
|---|---|
| [`ags/FEATURE_MAP.md`](ags/FEATURE_MAP.md) | which files make up each feature |
| [`ags/PRINCIPLES.md`](ags/PRINCIPLES.md) | why it is designed this way |
| [`ags/DESIGN.md`](ags/DESIGN.md) | tokens, type, motion and other visual rules |
| [`ags/scripts/dock-lab/`](ags/scripts/dock-lab/README.md) | trying changes in a nested session, away from the live shell |

Logic is kept in plain `*Model.ts` files with tests beside them. With Node.js installed:

```sh
cd ~/.config/ags && npm test
```
