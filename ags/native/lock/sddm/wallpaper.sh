#!/bin/sh
# usage: wallpaper.sh [IMAGE] — the wallpaper for SDDM's screen, which can't read the home folder: cropped to the
# screen and darkened as the lock screen does it (`wallpaper` in widget/common/wall.ts). Without an IMAGE, the
# current one. Called by hypr/scripts/wallpaper-set.sh; does nothing where the theme isn't installed.
set -eu
dir=${TACET_LOGIN_DIR:-/var/lib/tacet}
[ -w "$dir" ] || exit 0
img=${1:-$(cat ~/.cache/last_wall)}
size=1920x1080 # the laptop's screen; the theme fits it to any other
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
magick "${img}[0]" -auto-orient -background black -flatten -resize "$size^" -gravity center -extent "$size" -colorspace sRGB -depth 8 "$tmp/wall.png"
# what is behind the clock and the date, as 6 x 9 colours
magick "$tmp/wall.png" -gravity north -crop 50%x32%+0+216 +repage -scale '6x9!' -type TrueColor rgb:"$tmp/behind"
dim=$(node --input-type=module -e '
  import { readFileSync } from "node:fs"
  const { shadeAlpha } = await import(process.argv[1])
  const b = readFileSync(process.argv[2]), colours = []
  for (let i = 0; i + 2 < b.length; i += 3) colours.push([b[i], b[i + 1], b[i + 2]])
  console.log(Math.max(0.3, shadeAlpha(colours)))
' "$(dirname "$(realpath "$0")")/../../../widget/bar/menubar/shadeModel.ts" "$tmp/behind")
magick "$tmp/wall.png" -fill black -colorize "$(awk "BEGIN { print $dim * 100 }")%" -quality 95 "$tmp/wall.jpg"
# in one step: SDDM never finds half a picture
install -m644 "$tmp/wall.jpg" "$dir/.wall.jpg"
mv -f "$dir/.wall.jpg" "$dir/wall.jpg"
