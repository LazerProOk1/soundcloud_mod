#!/bin/bash
# Runs only on a fresh Actions Mac. This fixture is not bundled for end users.
set -euo pipefail
[[ "${RUNNER_OS:-}" == macOS && "${GITHUB_ACTIONS:-}" == true ]]
log="$HOME/Library/Logs/com.lazerprook1.soundcloudmod/desktop.log"
out="$RUNNER_TEMP/soundcloud-macos-window-test.log"
if grep -Fq '[MacShellTest]' "$log" 2>/dev/null; then
  echo 'Unexpected previous acceptance-test log' >&2
  exit 1
fi
pnpm tauri dev --no-watch --release --config '{"build":{"devUrl":"http://127.0.0.1:1420/tests/macos-shell/"}}' -- --locked > "$out" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for ((i=0; i<1200; i++)); do
  kill -0 "$pid" 2>/dev/null || break
  grep -Fq '[MacShellTest] FAIL' "$log" 2>/dev/null && break
  if grep -Fq '[MacShellTest] PASS' "$log" 2>/dev/null; then
    echo 'Passed macOS titlebar, mini and restore in a native webview.'
    exit 0
  fi
  sleep 1
done
tail -70 "$out" >&2
if [[ -f "$log" ]]; then tail -30 "$log" >&2; fi
echo 'Native macOS window acceptance test did not pass.' >&2
exit 1
