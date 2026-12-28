#!/usr/bin/env bash
# Connect the desktop's Todoist widget: asks for your API token (Todoist › Settings › Integrations ›
# Developer), checks it, and stores it in the keyring (`service todoist`). The token goes to curl on
# stdin and is never written to a file.
set -euo pipefail

read -rsp "Todoist API token: " token
echo
token=${token//[[:space:]]/}
[[ $token =~ ^[A-Za-z0-9._-]+$ ]] || { echo "That isn't a token." >&2; exit 1; }

status=$(printf 'header = "Authorization: Bearer %s"\n' "$token" |
  curl -sS -o /dev/null -w '%{http_code}' -K - 'https://api.todoist.com/api/v1/tasks/filter?query=today&limit=1')
if [[ $status != 200 ]]; then
  echo "Todoist didn't accept it (HTTP $status)." >&2
  exit 1
fi

printf '%s' "$token" | secret-tool store --label="Todoist API token" service todoist
echo "Connected. The widget picks it up the next time the desktop shows, or within 2 minutes."
