#!/bin/sh
# Rebuild and reinstall the Glass helper (libglass-1.so + Glass-1.typelib) and
# glass-wallprep into ~/.local. Run after a GTK or awww update, then restart AGS.
# After an awww update, also copy its Cargo.lock into wallprep/ (see wallprep/Cargo.toml).
set -eu
cd "$(dirname "$0")"
rm -rf build
meson setup build --prefix "$HOME/.local" --libdir lib
meson compile -C build
meson install -C build
cargo build --release --manifest-path wallprep/Cargo.toml
install -Dm755 wallprep/target/release/glass-wallprep "$HOME/.local/bin/glass-wallprep"
echo "Glass installed: $HOME/.local/lib/libglass-1.so, $HOME/.local/lib/girepository-1.0/Glass-1.typelib, $HOME/.local/bin/glass-wallprep"
