#!/usr/bin/env bash
# Open the disk image in Finder, photograph its window in the light and the dark look of the system,
# and check what lies inside. Usage: check-macos-dmg.sh <file.dmg> <folder for pictures>
set -euo pipefail
dmg=$1
out=$2
mkdir -p "$out"

hdiutil verify -quiet "$dmg"
mount=$(hdiutil attach "$dmg" | sed -n 's/.*\(\/Volumes\/.*\)/\1/p' | tail -1)
trap 'hdiutil detach -quiet -force "$mount" || true' EXIT
test -d "$mount/SoundCloud Mod.app"
test "$(readlink "$mount/Applications")" = /Applications
codesign --verify --deep "$mount/SoundCloud Mod.app"

for look in light dark; do
  osascript -e "tell application \"System Events\" to tell appearance preferences to set dark mode to $([ $look = dark ] && echo true || echo false)"
  open "$mount"
  sleep 4
  bounds=$(osascript -e 'tell application "Finder" to get bounds of front window' | tr -d ' ')
  IFS=, read -r left top right bottom <<<"$bounds"
  screencapture -x -R "$left,$top,$((right - left)),$((bottom - top))" "$out/dmg-$look.png"
  screencapture -x "$out/screen-$look.png"
  echo "$look $bounds"
done
