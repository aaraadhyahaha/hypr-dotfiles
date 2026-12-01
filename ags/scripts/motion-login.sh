#!/usr/bin/env bash
# Sign the desktop's Motion widget in: asks for your Motion password, and stores only the session
# id the server returns in the keyring (`service motion`). The password goes to curl on stdin and
# is never written anywhere.
set -euo pipefail

origin=https://motion.motion-worker.workers.dev

read -rsp "Motion password: " password
echo
sid=$(printf '%s' "$password" |
  curl -sS -o /dev/null -D - --data-urlencode password@- "$origin/oauth/login" |
  sed -n 's/^[Ss]et-[Cc]ookie: __Host-sid=\([^;]*\).*/\1/p')

if [[ -z $sid ]]; then
  echo "Sign-in failed (wrong password, or too many attempts)." >&2
  exit 1
fi

printf '%s' "$sid" | secret-tool store --label="Motion session" service motion
echo "Signed in. The widget picks it up within 5 minutes."
