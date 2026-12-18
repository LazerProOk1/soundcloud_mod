#!/bin/bash
# Smoke-check the artifact on a fresh native macOS runner, not a user's profile.
set -euo pipefail
app=${1:?expected a path to the packaged .app}
arch=${2:?expected arm64 or x86_64}
[[ "${RUNNER_OS:-}" == macOS && "${GITHUB_ACTIONS:-}" == true ]]
[[ -d "$app" ]] || { echo "Missing app: $app" >&2; exit 1; }
plist="$app/Contents/Info.plist"
identifier=$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$plist")
executable=$(/usr/libexec/PlistBuddy -c 'Print CFBundleExecutable' "$plist")
[[ "$identifier" == com.lazerprook1.soundcloudmod ]]
bin="$app/Contents/MacOS/$executable"
[[ -x "$bin" && "$(uname -m)" == "$arch" ]]
lipo -verify_arch "$arch" "$bin"
codesign --verify --strict "$app"
linked=$(otool -L "$bin")
if grep -E '/(opt/homebrew|usr/local|Users/runner)/' <<<"$linked"; then
  echo 'The packaged app depends on a build-machine library.' >&2
  exit 1
fi

log="$HOME/Library/Logs/$identifier/desktop.log"
# The workflow runs on a new hosted VM. Never accept a previous launch as proof.
[[ ! -e "$log" ]] || { echo 'Unexpected previous startup log' >&2; exit 1; }
"$bin" >"$RUNNER_TEMP/soundcloud-macos-stdio.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for ((i=0; i<60; i++)); do
  kill -0 "$pid" 2>/dev/null || break
  if grep -Fq '[Startup] ready' "$log" 2>/dev/null; then
    sleep 3
    kill -0 "$pid" && exit 0
    break
  fi
  sleep 1
done
cat "$RUNNER_TEMP/soundcloud-macos-stdio.log" >&2
if [[ -f "$log" ]]; then tail -40 "$log" >&2; fi
echo 'The packaged application did not reach native startup.' >&2
exit 1
