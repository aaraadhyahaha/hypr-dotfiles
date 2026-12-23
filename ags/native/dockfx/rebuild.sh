#!/bin/sh
# Rebuild and reinstall the dock effects' renderer (libdockfx-1.so + DockFx-1.typelib) into ~/.local,
# or the prefix given. Then restart AGS. Without it windows minimize without an effect.
set -eu
cd "$(dirname "$0")"
rm -rf build
meson setup build --prefix "${1:-$HOME/.local}" --libdir lib
meson compile -C build
meson install -C build
