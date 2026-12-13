# Source this to point hyprctl, grim, ags, wtype and vpointer.py at the lab instead of the real session.
_lab=/run/user/$(id -u)/dl
export HYPRLAND_INSTANCE_SIGNATURE="$(ls "$_lab/run/hypr" | head -1)"
export DBUS_SESSION_BUS_ADDRESS="$(sed -n 's/^DBUS_SESSION_BUS_ADDRESS=//p' "$_lab/session.env")"
export WAYLAND_DISPLAY="$(sed -n 's/^WAYLAND_DISPLAY=//p' "$_lab/session.env")"
export XDG_RUNTIME_DIR="$_lab/run" XDG_STATE_HOME="$_lab/state" XDG_CACHE_HOME="$_lab/cache" XDG_DATA_HOME="$_lab/data"
export DOCKLAB_DIR="$_lab"
# a private copy of dconf (made by start.sh), so the lab never writes the real DND or settings
export DCONF_PROFILE="$_lab/dconf-profile"
