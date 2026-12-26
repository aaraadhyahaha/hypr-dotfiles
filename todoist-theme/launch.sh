#!/usr/bin/env bash
# Runs Todoist with theme.css. Keeps an unpacked copy of the installed AppImage in
# ~/.local/share/todoist-themed, rebuilt whenever the package (or loader.js) changes.
# If the copy cannot be built, starts the normal Todoist instead.
src=/opt/todoist-appimage/todoist-appimage.AppImage
here=$HOME/.config/todoist-theme
root=$HOME/.local/share/todoist-themed

build() {
  local tmp r
  mkdir -p "$root" && tmp=$(mktemp -d "$root/.build.XXXXXX") || return 1
  if (cd "$tmp" && "$src" --appimage-extract >/dev/null) &&
    r=$tmp/squashfs-root/resources &&
    mv "$r/app.asar" "$r/todoist.asar" &&
    { [ ! -e "$r/app.asar.unpacked" ] || mv "$r/app.asar.unpacked" "$r/todoist.asar.unpacked"; } &&
    mkdir "$r/app" && cp "$here/loader.js" "$r/app/loader.js" &&
    python3 -I "$here/app-package.py" "$r/todoist.asar" >"$r/app/package.json" &&
    [ -s "$r/app/package.json" ] &&
    chmod 755 "$tmp/squashfs-root" && mv -T "$tmp/squashfs-root" "$app"; then
    rm -rf "$tmp"
  else
    rm -rf "$tmp"
    return 1
  fi
}

id=$( { stat -Lc '%s %Y' "$src"; cat "$here/loader.js"; } 2>/dev/null | sha256sum | cut -c1-12)
app=$root/$id
if [ ! -x "$app/AppRun" ]; then
  build || {
    [ "$1" = --build-only ] && { echo "todoist-theme: build failed" >&2; exit 1; }
    echo "todoist-theme: build failed, starting plain Todoist" >&2; exec /usr/bin/todoist "$@"
  }
  for old in "$root"/*/; do
    old=${old%/}
    [ "$old" = "$app" ] || pgrep -f "^$old/todoist" >/dev/null || rm -rf "$old"
  done
fi
[ "$1" = --build-only ] && { echo "$app"; exit; }
unset APPDIR APPIMAGE
exec "$app/AppRun" "$@"
