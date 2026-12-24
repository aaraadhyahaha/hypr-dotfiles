-- Autostart: https://wiki.hypr.land/Configuring/Basics/Autostart/

hl.on("hyprland.start", function()
    -- First: SDDM opens this session without a password, so our lock screen asks for it (ags lock.screen).
    -- Does nothing when SDDM's own screen asked. hyprlock if ours isn't installed.
    hl.exec_cmd("test -x ~/.local/bin/tacet-lock && exec ~/.local/bin/tacet-lock --login; exec hyprlock")
    -- ~/.local/bin/ags sets GDK_WAYLAND_DISABLE so GTK 4.24 does not break layer-rule blur
    -- restarts AGS if it crashes (scripts/ags-run.sh)
    hl.exec_cmd("~/.config/hypr/scripts/ags-run.sh")
    hl.exec_cmd("hyprctl setcursor MacTahoe-dark-cursors 20")
    hl.exec_cmd("~/.config/hypr/scripts/hypridle-run.sh")
    hl.exec_cmd("nm-applet --indicator")
    -- admin password prompts are the shell's (ags auth.prompt), which starts KDE's agent where it can't
    hl.exec_cmd("wl-paste --watch cliphist store")
    hl.exec_cmd("wl-paste --type text --watch cliphist store")
    hl.exec_cmd("wl-paste --type image --watch cliphist store")
    hl.exec_cmd("~/.config/hypr/scripts/wallpaper-init.sh")
end)
