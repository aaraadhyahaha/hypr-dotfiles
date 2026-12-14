#!/bin/sh
# Capture one surface in every state across scales, wallpapers and theme modes, in the nested lab.
# Nothing on the user's screen changes; the live shell and colors.scss are never touched.
#
# usage: run.sh RECIPE [-s "1 1.5"] [-w "a.jpg b.png"] [-m "dark light"] [-r REV] [-l LABEL] [-a]
#   RECIPE  name in recipes/ (launcher) or a path to a recipe file
#   -s      scales (default "1 1.5")
#   -w      wallpapers, names in ~/Pictures/Wallpapers or paths (default: the current one)
#   -m      theme modes (default "dark")
#   -r      render a git revision instead of the working tree (e.g. -r HEAD for a "before")
#   -l      label for this run (default: short sha, plus "-dirty" when the tree has changes)
#   -a      record motion (`rec`) in every case; by default only with the first wallpaper of each
#           scale and mode, since the wallpaper doesn't change motion
# Output: ${XDG_CACHE_HOME:-~/.cache}/ui-shots/<recipe>/<label>/<scale>-<wall>-<mode>/<shot>.png
#         and compare/<shot>.png: every case of one shot side by side, labelled.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
lab="$repo/scripts/dock-lab"

[ $# -ge 1 ] || { sed -n '5,16p' "$0"; exit 1; }
recipe=$1; shift
[ -f "$recipe" ] || recipe="$here/recipes/$recipe.sh"
[ -f "$recipe" ] || { echo "no recipe $recipe" >&2; exit 1; }
name=$(basename "$recipe" .sh)

scales="1 1.5"; walls=""; modes="dark"; rev=""; label=""; rec_all=0
while getopts s:w:m:r:l:a o; do
  case $o in
    s) scales=$OPTARG ;; w) walls=$OPTARG ;; m) modes=$OPTARG ;; r) rev=$OPTARG ;; l) label=$OPTARG ;;
    a) rec_all=1 ;;
    *) exit 1 ;;
  esac
done
[ -n "$walls" ] || walls=$(cat ~/.cache/last_wall)
first_wall=${walls%% *}
if [ -z "$label" ]; then
  if [ -n "$rev" ]; then label=$(git -C "$repo" rev-parse --short "$rev")
  else label=$(git -C "$repo" rev-parse --short HEAD)$(git -C "$repo" diff --quiet HEAD -- . 2>/dev/null || echo -dirty)
  fi
fi
out="${XDG_CACHE_HOME:-$HOME/.cache}/ui-shots/$name/$label"
rm -rf "$out"; mkdir -p "$out"

# A private copy of the shell: the working tree, or the tree with REV's tracked files laid over it
# (untracked build products such as native/ stay). colors.scss is regenerated per case in the copy.
work=$(mktemp -d "${XDG_RUNTIME_DIR:-/tmp}/ui-shots.XXXXXX")
stop_lab() {
  [ -s "$work/awww.pid" ] && kill "$(cat "$work/awww.pid")" 2>/dev/null
  rm -f "$work/awww.pid"
  "$lab/stop.sh" >/dev/null 2>&1 || true
}
cleanup() { stop_lab; rm -rf "$work"; }
trap cleanup EXIT INT TERM
copy="$work/repo"
# Big generated or built folders are linked, not copied (native/ holds the 280MB glass build), so
# they always come from the working tree, and REV's files are never written through the links.
linked="node_modules @girs native docs"
mkdir -p "$copy"
tar -C "$repo" --exclude=./.git $(for d in $linked; do printf ' --exclude=./%s' "$d"; done) -cf - . | tar -C "$copy" -xf -
for d in $linked; do ln -s "$repo/$d" "$copy/$d"; done
[ -z "$rev" ] || git -C "$repo" archive "$rev" -- . $(for d in $linked; do printf " :(exclude)%s" "$d"; done) | tar -x -C "$copy"

# matugen config: the user's [config] section, plus only the ags template, written into the copy
mconf="$work/matugen.toml"
sed '/^\[templates\./,$d' ~/.config/matugen/config.toml >"$mconf"
cat >>"$mconf" <<EOF

[templates.ags]
input_path = '$HOME/.config/matugen/templates/ags-colors.scss'
output_path = '$copy/colors.scss'
EOF
idx=$(cat ~/.cache/theme_idx 2>/dev/null || echo 0)

for scale in $scales; do
  stop_lab
  "$lab/start.sh" "$scale" >/dev/null
  for wall in $walls; do
    rec=$rec_all; [ "$wall" = "$first_wall" ] && rec=1
    [ -f "$wall" ] || wall="$HOME/Pictures/Wallpapers/$wall"
    wname=$(basename "$wall" | sed 's/\.[^.]*$//')
    for mode in $modes; do
      case_dir="$out/$scale-$wname-$mode"
      mkdir -p "$case_dir"
      matugen -c "$mconf" image "$wall" -m "$mode" --source-color-index "$idx" -q
      (
        . "$lab/env.sh"
        if [ "$mode" = light ]; then scheme=prefer-light; icons=Inlay-Light; else scheme=prefer-dark; icons=Inlay-Dark; fi
        gsettings set org.gnome.desktop.interface color-scheme $scheme
        gsettings set org.gnome.desktop.interface icon-theme $icons
        if ! awww query >/dev/null 2>&1; then
          setsid awww-daemon >/dev/null 2>&1 &
          echo $! >"$work/awww.pid"
        fi
        i=0; until awww query >/dev/null 2>&1; do i=$((i + 1)); [ $i -gt 50 ] && break; sleep 0.1; done
        awww img "$wall" --transition-type none >/dev/null
        "$lab/shell.sh" "$copy" >/dev/null
        sleep 1.5 # glass measures the backdrop after the shell comes up
        UI_OUT="$case_dir" UI_LAB="$lab" UI_HERE="$here" UI_REC="$rec" sh -c ". '$here/lib.sh'; . '$recipe'"
        "$lab/shell.sh" stop
      ) || echo "case $scale-$wname-$mode failed (lab log: /run/user/$(id -u)/dl/ags.log)" >&2
    done
  done
done

# one labelled sheet per shot, every case side by side, scaled to half for an overview; built in
# parallel, and skipped when there's only one case (the case dir is the same picture at full size)
if [ "$(find "$out" -mindepth 1 -maxdepth 1 -type d | wc -l)" -gt 1 ]; then
  mkdir -p "$out/compare"
  for f in "$out"/*/*.png; do [ -e "$f" ] && basename "$f"; done | grep -v "\.strip\.png$" | sort -u |
    xargs -P "$(nproc)" -I{} sh -c '
      out=$1 shot=$2; set --
      for d in "$out"/*/; do
        [ -f "$d$shot" ] && set -- "$@" -label "$(basename "$d")" "$d$shot"
      done
      magick montage "$@" -tile 2x -geometry "50%+8+8" -background "#202020" -fill "#e0e0e0" \
        -pointsize 18 "$out/compare/$shot" 2>/dev/null || true' sh "$out" {}
fi
echo "$out"
