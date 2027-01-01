#!/bin/sh
# Rebuild and reinstall glass-wallprep into ~/.local/bin, then restart AGS. Without it the shade behind the menu bar
# stays at its safe strength, and the lock screen decodes the wallpaper itself.
# Run it after an awww update, with awww's Cargo.lock copied here first (see Cargo.toml).
set -eu
cd "$(dirname "$0")"
cargo build --release
install -Dm755 target/release/glass-wallprep "$HOME/.local/bin/glass-wallprep"
echo "installed: $HOME/.local/bin/glass-wallprep"
