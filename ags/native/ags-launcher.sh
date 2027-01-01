#!/bin/sh
# GTK 4.24 binds ext_background_effect_v1 with an empty region on every
# surface, which makes Hyprland 0.56 skip layer-rule blur. Hide the protocol
# from GDK for every AGS launch path (keybinds, agsr, manual runs).
# Remove once Hyprland handles empty background-effect regions.
export GDK_WAYLAND_DISABLE="${GDK_WAYLAND_DISABLE:+$GDK_WAYLAND_DISABLE,}ext_background_effect_manager_v1"
# Crisp fonts (fontbench config E): FreeType stem darkening, also set in
# environment.d/60-font-render.conf and hypr env.lua; here so manual runs from an
# older terminal get it too.
export FREETYPE_PROPERTIES="${FREETYPE_PROPERTIES:-cff:no-stem-darkening=0 autofitter:no-stem-darkening=0}"
# The dock effects' renderer (gi://DockFx, ~/.config/ags/native/dockfx, installed by its
# rebuild.sh). Without these windows minimize without an effect.
export GI_TYPELIB_PATH="$HOME/.local/lib/girepository-1.0${GI_TYPELIB_PATH:+:$GI_TYPELIB_PATH}"
export LD_LIBRARY_PATH="$HOME/.local/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
exec /usr/bin/ags "$@"
