#!/usr/bin/env bash
# Double-click to start Lumen Home on a Mac.
# First run after getting this folder (via `git clone` or GitHub Desktop): macOS Gatekeeper blocks a plain
# double-click on a new script. Right-click this file → Open, then confirm "Open" in the dialog — once only.
cd "$(dirname "$0")" || exit 1
./start.sh "$@"
status=$?
if [ "$status" -ne 0 ]; then
  echo
  read -r -p "Lumen Home stopped (code $status). Press Enter to close this window. " _
fi
exit "$status"
