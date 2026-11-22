#!/bin/sh
# testwall.sh OUT.png: the temporary high-contrast wallpaper for checking the glass optics.
# 3840x2160 (2x the 1920x1080 output, so awww's Lanczos3 downscale runs too). The top 120
# source rows (the bar's 60 physical rows) hold, left to right: 45° stripes, vertical stripes
# and horizontal stripes (start pill), text between two rules (clock pill), a checker and
# small text (status pill). Show it with awww img (same transition as wallpaper-set.sh), then
# put the real wallpaper back with ~/.config/hypr/scripts/wallpaper-set.sh "$(cat ~/.cache/last_wall)".
set -eu
out="${1:?usage: testwall.sh OUT.png}"
magick -size 3840x2160 xc:white \
  \( -size 3840x240 pattern:left45 -scale 600% -crop 3840x240+0+0 +repage \) -geometry +0+0 -composite \
  -fill white -draw "rectangle 60,0 1340,240" \
  -fill black -draw "$(for x in $(seq 80 16 760); do printf 'rectangle %d,0 %d,240 ' "$x" $((x + 7)); done)" \
  -draw "$(for y in $(seq 0 12 240); do printf 'rectangle 780,%d 1320,%d ' "$y" $((y + 5)); done)" \
  -fill white -draw "rectangle 1680,0 2160,240" -fill black -font DejaVu-Sans-Bold -pointsize 30 \
  -draw "rectangle 1680,22 2160,25" -draw "rectangle 1680,95 2160,98" \
  -annotate +1715+72 "Readable centre 0123" \
  -fill white -draw "rectangle 2560,0 3200,240" -fill black \
  -draw "$(for y in $(seq 0 16 240); do for x in $(seq 2560 16 3200); do [ $(((x / 16 + y / 16) % 2)) = 0 ] && printf 'rectangle %d,%d %d,%d ' "$x" "$y" $((x + 7)) $((y + 7)); done; done)" \
  -fill white -draw "rectangle 3200,0 3840,240" -fill black -font DejaVu-Sans -pointsize 26 -annotate +3240+70 "The quick brown fox jumps" \
  -fill black -font DejaVu-Sans-Bold -pointsize 120 -gravity center -annotate +0+0 "GLASS TEST WALLPAPER (temporary)" \
  "$out"
