#!/bin/sh
# Rebuild and reinstall the Glass helper (libglass-1.so + Glass-1.typelib) into
# ~/.local. Run after a GTK update, then restart AGS.
set -eu
cd "$(dirname "$0")"
rm -rf build
meson setup build --prefix "$HOME/.local" --libdir lib
meson compile -C build
meson install -C build
echo "Glass installed: $HOME/.local/lib/libglass-1.so, $HOME/.local/lib/girepository-1.0/Glass-1.typelib"
