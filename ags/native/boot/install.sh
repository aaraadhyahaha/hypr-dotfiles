#!/bin/sh
# Boot with Tacet's mark instead of Arch's logo and the kernel's text. Run as root:
#   sudo native/boot/install.sh            changes the `linux` boot image only; linux-lts stays as it is
#   sudo native/boot/install.sh --remove   everything as before
# If it doesn't boot: hold Space at power-on, choose arch-linux-lts, run --remove.
# Run it again after changing /etc/kernel/cmdline or anything here.
set -eu
cd "$(dirname "$0")"
preset=/etc/mkinitcpio.d/linux.preset saved=/etc/mkinitcpio.d/linux.preset.before-tacet
cmdline=/etc/kernel/cmdline-tacet conf=/etc/mkinitcpio-tacet.conf splash=/usr/local/share/tacet/splash.bmp
fail() { echo "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || fail "run it with sudo"
# one image at a time, and never one pacman is building
[ ! -e /var/lib/pacman/db.lck ] || fail "pacman is running: wait for it"

if [ "${1:-}" = --remove ]; then
  [ -f "$saved" ] || fail "not installed: no $saved"
  cp -p "$saved" "$preset"
  mkinitcpio -p linux || fail "the old image could not be built: nothing was deleted, try again before rebooting"
  rm -f "$saved" "$cmdline" "$conf" "$splash"
  echo "removed: the next boot is as it was"
  exit
fi

lts=/boot/EFI/Linux/arch-linux-lts.efi
[ -s "$lts" ] || fail "no $lts: there would be no way back"
[ -s /etc/kernel/cmdline ] || fail "no /etc/kernel/cmdline to start from"
uki=$(. "$preset" && echo "${default_uki:-}")
[ -n "$uki" ] && [ -s "$uki" ] || fail "$preset builds no unified image: not the setup this was written for"
grep -qE '^HOOKS=.*(encrypt|lvm2|mdadm|resume)' /etc/mkinitcpio.conf &&
  fail "/etc/mkinitcpio.conf has hooks this image would lack"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
python3 -I splash.py "$tmp/splash.bmp"
line=$(tr '\n' ' ' </etc/kernel/cmdline | sed 's/ *$//')
case " $line " in *" quiet "*) ;; *) line="$line quiet" ;; esac
echo "$line" >"$tmp/cmdline"

# build it aside first: a config that doesn't build never reaches the boot partition
kver=$(. "$preset" && echo "$ALL_kver")
mkinitcpio -c "$PWD/mkinitcpio.conf" -k "$kver" -U "$tmp/test.efi" --cmdline "$tmp/cmdline" --splash "$tmp/splash.bmp" ||
  fail "the test image did not build: nothing was changed"
free=$(df --output=avail -B1 "$(dirname "$uki")" | tail -1)
[ "$free" -gt $(($(stat -c %s "$tmp/test.efi") * 2)) ] || fail "too little room on the boot partition: nothing was changed"

[ -f "$saved" ] || cp -p "$preset" "$saved"
install -Dm644 "$tmp/splash.bmp" "$splash"
install -Dm644 "$tmp/cmdline" "$cmdline"
install -Dm644 mkinitcpio.conf "$conf"
# from the saved one, so a second run gives the same
sed '/^default_config=/d; /^default_options=/d' "$saved" >"$tmp/preset"
cat >>"$tmp/preset" <<EOF

# Tacet's quiet boot (native/boot/install.sh; the file before it: $saved)
default_config="$conf"
default_options="--cmdline $cmdline --splash $splash"
EOF
install -m644 "$tmp/preset" "$preset"
if ! mkinitcpio -p linux; then
  cp -p "$saved" "$preset"
  mkinitcpio -p linux || fail "NEITHER image could be built. Don't reboot into arch-linux: choose arch-linux-lts"
  fail "the new image could not be built: the old one is back"
fi
echo "installed: used from the next boot on. Way back: hold Space, arch-linux-lts, then $PWD/install.sh --remove"
