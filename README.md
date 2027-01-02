<div align="center">

<a href="https://aaraadhyahaha.github.io/hypr-dotfiles/"><img src=".github/assets/hero.svg" alt="Tacet: a calm Hyprland desktop, with a shell written from scratch. The desktop with its menu bar, frosted widgets and dock" width="100%"></a>

<a href="https://aaraadhyahaha.github.io/hypr-dotfiles/"><img src=".github/assets/nav-live.svg" alt="Try it live: the desktop as a website" height="36"></a>&nbsp;<a href="#tour"><img src=".github/assets/nav-tour.svg" alt="Tour" height="36"></a>&nbsp;<a href="#keys"><img src=".github/assets/nav-keys.svg" alt="Keys" height="36"></a>&nbsp;<a href="#install"><img src=".github/assets/nav-install.svg" alt="Install" height="36"></a>&nbsp;<a href="#not-included"><img src=".github/assets/nav-missing.svg" alt="Not included" height="36"></a>&nbsp;<a href="#development"><img src=".github/assets/nav-dev.svg" alt="Development" height="36"></a>

</div>

<img src=".github/assets/principles.svg" alt="One shell: bar, dock, launcher, Settings, notifications and lock screen. One ink: the colour is your wallpaper's, and the shell uses colour only for warnings. Start to finish: one mark opens the desktop at login and closes it at shutdown. Motion that explains: a minimized window pours into the dock. Keyboard first: everything opens from a key. No config hunting: a Settings app with twelve pages and live search." width="100%">

<a name="tour"></a>
<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/h-tour-dark.svg">
  <img src=".github/assets/h-tour-light.svg" alt="Tour" width="100%">
</picture>

> [!NOTE]
> The screenshots come from a throwaway demo session. Its files, networks, devices, readings,
> notifications and music are made up. Only the wallpaper is real.

<img src=".github/assets/menubar.svg" alt="Menu bar: six menus, for the logo, Window, Wi-Fi, media player, focus timer and Control Center" width="100%">

<img src=".github/assets/dock.svg" alt="Dock: magnification, badges, window previews, folder stacks, Trash and per-app sound. Super+H minimizes into it" width="100%">

<img src=".github/assets/launcher.svg" alt="Launcher, Super+Space: apps and actions" width="50%"><img src=".github/assets/files.svg" alt="File search with previews, Super+Shift+F" width="50%">
<img src=".github/assets/clipboard.svg" alt="Clipboard history, Super+Shift+V" width="50%"><img src=".github/assets/stack.svg" alt="Folder stacks, opened from the dock" width="50%">

<img src=".github/assets/prefixes.svg" alt="In the launcher, = calculates with units, : finds emoji, > runs a command, / searches files and , searches PDFs. Or type an action: timer 10m tea, vol 30, wifi off, dark, focus 25" width="100%">

<a href="https://github.com/aaraadhyahaha/river"><img src=".github/assets/river.svg" alt="River, on Right Alt: push-to-talk dictation. Your speech is recognised in the cloud, with your own API keys: there is no offline mode. River is a separate program, github.com/aaraadhyahaha/river; this repository has its pill and its key bind. Three drawings of the pill, a short stretch of river: a white line that winds with your voice, over the coloured courses it has left. Hold to talk: a draft shows as you speak. Tap for hands-free, with a ring at the source and the time riding on the water: tap again to finish, Esc to cancel. A note in a still pool if it needs you: a muted mic, or text copied instead" width="100%"></a>

<img src=".github/assets/windows.svg" alt="Windows: dwindle tiling with soft blur. Super+V floats, Super+F hides everything but the windows, Super+D opens the Desk" width="100%">

<img src=".github/assets/lock.svg" alt="Lock screen: a program of its own with a large serif clock, with hyprlock as the fallback. Shutting down asks your apps to close first, waits for unsaved work, and never forces them on its own" width="100%">

<img src=".github/assets/settings.svg" alt="Settings app, Super+comma" width="50%"><img src=".github/assets/notices.svg" alt="Notifications, Super+N: toasts drop from the clock, then wait by the calendar" width="50%">
<img src=".github/assets/widgets.svg" alt="Desktop widget gallery, Super+G" width="50%"><img src=".github/assets/capture.svg" alt="Screenshots, Print: region, window or screen, then edit or copy. Or record" width="50%">

<img src=".github/assets/osd.svg" alt="Volume and brightness: one small card above the dock, drawn like the menus, that leaves by itself. It also answers for the microphone, Caps Lock, the keyboard light and a new sound output" width="100%">

<a href="https://github.com/InioX/matugen"><img src=".github/assets/themes.svg" alt="Light and dark, Super+W: pick a wallpaper from a grid, and matugen themes the shell, kitty, fish, starship, GTK, Qt and hyprlock from it" width="100%"></a>

<a name="keys"></a>
<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/h-keys-dark.svg">
  <img src=".github/assets/h-keys-light.svg" alt="Keys" width="100%">
</picture>

<img src=".github/assets/keyboard.svg" alt="Keyboard map. With Super: Q terminal, E files, Space launcher, A Control Center, C close, V float, L lock. Right Alt, without Super, dictates. The full list follows" width="100%">

<details>
<summary><b>All shortcuts</b></summary>

| Keys | Action |
|---|---|
| **Apps** | |
| `Super + Q` / `E` | terminal / files (Yazi) |
| `Super + Space` / `.` | launcher / emoji |
| `Super + Shift + F` / `V` | find files / clipboard |
| `Super + O` | find a PDF |
| `Right Alt` | dictate with River: hold to talk, or tap for hands-free; `Esc` cancels |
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

</details>

<a name="install"></a>
<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/h-install-dark.svg">
  <img src=".github/assets/h-install-light.svg" alt="Install" width="100%">
</picture>

<img src=".github/assets/steps.svg" alt="Packages, config, native parts, first run, then login and boot, which is optional" width="100%">

> [!WARNING]
> This is one person's setup for an Arch Linux laptop, not an installer. It was built on Hyprland 0.57,
> GTK 4.24 and AGS 3.1. Read the scripts before you run them, and keep another session to log in to.

<details>
<summary><b>1. Packages</b></summary>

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

</details>

<details>
<summary><b>2. Config</b></summary>

The root of this repository maps to `~/.config`.

```sh
git clone https://github.com/aaraadhyahaha/hypr-dotfiles
cd hypr-dotfiles

# back up these folders first if you have them: files with the same name are overwritten
cp -r ags hypr kitty fish fastfetch matugen qt5ct qt6ct environment.d fontconfig yazi todoist-theme ~/.config/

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

Optional: the Todoist desktop widget, which shows the tasks of any Todoist filter. Sign in with your
API token (Todoist › Settings › Integrations › Developer), then add the widget from the gallery
(`Super + G`). The script checks the token and keeps it in your keyring:

```sh
~/.config/ags/scripts/todoist-login.sh
```

Optional: Todoist in Kanagawa colours and SF Pro Text. It needs `todoist-appimage` (AUR), Python and the
SF Pro fonts. Make its launcher entry start the themed copy, then set Todoist's own theme to Dark:

```sh
sed "s#env DESKTOPINTEGRATION=false /usr/bin/todoist#$HOME/.config/todoist-theme/launch.sh#" \
  /usr/share/applications/todoist.desktop > ~/.local/share/applications/todoist.desktop
```

The copy takes about 300 MB in `~/.local/share/todoist-themed` and is rebuilt when the package updates.

</details>

<details>
<summary><b>3. Native parts</b></summary>

```sh
# AGS wrapper: sets the blur, font and library paths. ~/.local/bin must come before /usr/bin in PATH.
install -Dm755 ~/.config/ags/native/ags-launcher.sh ~/.local/bin/ags

~/.config/ags/native/wallprep/rebuild.sh # reads the wallpaper, for the shade behind the menu bar
~/.config/ags/native/dockfx/rebuild.sh   # the dock's genie and scale effects
~/.config/ags/native/lock/rebuild.sh     # the lock screen
```

Each is optional. Without them the shade behind the menu bar stays at one strength, windows minimize without
an effect, and hyprlock locks the screen.

</details>

<details>
<summary><b>4. First run</b></summary>

The colour files are generated, not in the repository, and the shell can't start without them. Put some
images in `~/Pictures/Wallpapers` and create the colours **before** the first login, from a TTY:

```sh
wall=~/Pictures/Wallpapers/your-image.jpg
mkdir -p ~/.cache && echo "$wall" > ~/.cache/last_wall
matugen image "$wall" -m dark --source-color-index 0
```

Log in to Hyprland. `Super + W` changes the wallpaper and the colours from then on.

</details>

<details>
<summary><b>5. Login and boot (optional)</b></summary>

These change system files, so read them first. Each one takes `--remove` to undo it.

| Script, run with `sudo` | What it does | Needs |
|---|---|---|
| `ags/native/lock/login/install.sh` | SDDM logs in by itself once per boot, and Tacet's lock screen asks for the password | SDDM and the lock screen from step 3 |
| `ags/native/lock/sddm/install.sh` | SDDM's own screen, seen after a log out, matches the lock screen | the Tacet Serif and SF Pro fonts |
| `ags/native/boot/install.sh` | the mark on black instead of boot text | a unified kernel image, with `linux-lts` as the way back |

</details>

<a name="not-included"></a>
<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/h-missing-dark.svg">
  <img src=".github/assets/h-missing-light.svg" alt="Not included" width="100%">
</picture>

<img src=".github/assets/missing.svg" alt="Tacet Serif, cut from Newsreader: without it titles use SF Pro or your serif. Pane Voice icons: symbols can use Material Symbols Rounded; set app icons in hypr/scripts/theme-apply.sh. SF Pro: your default sans-serif. MacTahoe cursors: set your own in hypr/conf/env.lua and autostart.lua. slate, a todo overlay on Super+T: remove the bind in hypr/conf/binds.lua. River, the dictation service behind Right Alt: a separate program, github.com/aaraadhyahaha/river, and it uses the cloud. Without it the pill never appears and the key does nothing useful; remove the bind in hypr/conf/binds.lua" width="100%">

<a name="development"></a>
<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/h-dev-dark.svg">
  <img src=".github/assets/h-dev-light.svg" alt="Development" width="100%">
</picture>

<img src=".github/assets/tree.svg" alt="ags is the shell: widget, service, styles and native. hypr is the Hyprland config in Lua. matugen holds colour templates. kitty, fish, fastfetch and yazi are the terminal side. todoist-theme gives Todoist Vaultite's colours" width="100%">

<a href="ags/FEATURE_MAP.md"><img src=".github/assets/doc-map.svg" alt="Feature map" width="25%"></a><a href="ags/PRINCIPLES.md"><img src=".github/assets/doc-principles.svg" alt="Principles" width="25%"></a><a href="ags/DESIGN.md"><img src=".github/assets/doc-design.svg" alt="Design rules" width="25%"></a><a href="ags/scripts/dock-lab/README.md"><img src=".github/assets/doc-lab.svg" alt="Test lab" width="25%"></a>

Logic is kept in plain `*Model.ts` files with tests beside them. With Node.js installed:

```sh
cd ~/.config/ags && npm test
```

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/footer-dark.svg">
  <img src=".github/assets/footer-light.svg" alt="Tacet is the word in sheet music that tells an instrument to stay silent" width="100%">
</picture>
