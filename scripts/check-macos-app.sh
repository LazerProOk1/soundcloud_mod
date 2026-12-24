#!/bin/bash
# Smoke-check the artifact on a fresh native macOS runner, not a user's profile.
set -euo pipefail
app=${1:?expected a path to the packaged .app}
arch=${2:?expected arm64 or x86_64}
expected_icon=${3:?expected the project icon source path}
[[ "${RUNNER_OS:-}" == macOS && "${GITHUB_ACTIONS:-}" == true ]]
[[ -d "$app" ]] || { echo "Missing app: $app" >&2; exit 1; }
plist="$app/Contents/Info.plist"
identifier=$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$plist")
executable=$(/usr/libexec/PlistBuddy -c 'Print CFBundleExecutable' "$plist")
[[ "$identifier" == com.lazerprook1.soundcloudmod ]]
bin="$app/Contents/MacOS/$executable"
[[ -x "$bin" && "$(uname -m)" == "$arch" ]]
lipo "$bin" -verify_arch "$arch"
name=$(/usr/libexec/PlistBuddy -c 'Print CFBundleName' "$plist")
icon=$(/usr/libexec/PlistBuddy -c 'Print CFBundleIconFile' "$plist")
case "$icon" in *.icns) ;; *) icon="$icon.icns" ;; esac
[[ "$name" == 'SoundCloud Mod' && -s "$app/Contents/Resources/$icon" ]]
cmp -s "$expected_icon" "$app/Contents/Resources/$icon" || {
  echo 'The packaged icon differs from the project icon.' >&2
  exit 1
}
# From macOS 26 on the icon comes from here: orange by day, black in the dark mode.
[[ "$(/usr/libexec/PlistBuddy -c 'Print CFBundleIconName' "$plist")" == AppIcon ]]
[[ -s "$app/Contents/Resources/Assets.car" ]]
printf 'Bundle name: %s; icon: %s\n' "$name" "$icon"
shasum -a 256 "$app/Contents/Resources/$icon"
codesign --verify --strict "$app"
# otool's first line names the inspected executable itself.
linked=$(otool -L "$bin" | sed '1d')
if grep -E '/(opt/homebrew|usr/local|Users/runner)/' <<<"$linked"; then
  echo 'The packaged app depends on a build-machine library.' >&2
  exit 1
fi

log="$HOME/Library/Logs/$identifier/desktop.log"
# The workflow runs on a new hosted VM. Never accept a previous launch as proof.
[[ ! -e "$log" ]] || { echo 'Unexpected previous startup log' >&2; exit 1; }
# The place an earlier run left: the window has to open there.
data="$HOME/Library/Application Support/$identifier"
mkdir -p "$data"
printf '{"rect":{"x":50.0,"y":70.0,"width":840.0,"height":520.0},"maximized":false}' >"$data/window.json"
window_place() {
  swift - "$1" <<'SWIFT'
import CoreGraphics
let pid = Int(CommandLine.arguments[1])
let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
for window in all where window[kCGWindowOwnerPID as String] as? Int == pid {
    guard let b = window[kCGWindowBounds as String] as? [String: Double], b["Width"]! > 300 else { continue }
    print(["X", "Y", "Width", "Height"].map { String(Int(b[$0]!.rounded())) }.joined(separator: " "))
}
SWIFT
}
"$bin" >"$RUNNER_TEMP/soundcloud-macos-stdio.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for ((i=0; i<60; i++)); do
  kill -0 "$pid" 2>/dev/null || break
  # This is emitted through real frontend IPC only after React bootstrap and two frames.
  if grep -Fq '[Startup] ready' "$log" 2>/dev/null &&
    grep -Fq '[Perf] UI watchdog started' "$log" 2>/dev/null; then
    sleep 3
    if kill -0 "$pid" 2>/dev/null; then
      echo 'Packaged native services and post-paint frontend IPC reached.'
      place=$(window_place "$pid")
      echo "Window opened at: $place"
      # The system rounds outwards, so a point more or less is the same place.
      awk '{ ok = NF == 4 && ($1-50)^2 <= 4 && ($2-70)^2 <= 4 && ($3-840)^2 <= 4 && ($4-520)^2 <= 4 }
        END { exit !ok }' <<<"$place" || {
        echo 'The window did not open at the saved place.' >&2
        exit 1
      }
      exit 0
    fi
    break
  fi
  sleep 1
done
cat "$RUNNER_TEMP/soundcloud-macos-stdio.log" >&2
if [[ -f "$log" ]]; then tail -40 "$log" >&2; fi
echo 'The packaged application did not reach native startup and post-paint frontend IPC.' >&2
exit 1
