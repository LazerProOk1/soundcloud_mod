#!/usr/bin/env bash
# A program linked with an SDK older than macOS 26 gets the old window buttons from newer systems.
# Usage: check-macos-sdk.sh <path to the .app>
set -euo pipefail
for bin in "${1:?expected a path to the .app}"/Contents/MacOS/*; do
  sdk=$(vtool -show-build "$bin" | awk '$1 == "sdk" { print $2 }')
  echo "$(basename "$bin"): SDK $sdk"
  [[ "${sdk%%.*}" -ge 26 ]] || { echo 'Built with an old SDK: look at DEVELOPER_DIR.' >&2; exit 1; }
done
