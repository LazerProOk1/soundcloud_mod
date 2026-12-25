#!/usr/bin/env bash
# Puts the Visual C++ files that onnxruntime.dll needs into desktop/src-tauri/windows-runtime, from
# where they go beside the program (nsis/runtime.conf.json). A fresh Windows has none of them, and
# without them the words of a song cannot be placed by the voice. Runs in Git Bash on a build machine.
set -euo pipefail
shopt -s nullglob
sets=("${PROGRAMFILES_DIR:-/c/Program Files}/Microsoft Visual Studio/"*/*/VC/Redist/MSVC/*/x64/Microsoft.VC*.CRT)
[ ${#sets[@]} -gt 0 ] || { echo "no Visual C++ files on this machine" >&2; exit 1; }
to="$(dirname "$0")/../desktop/src-tauri/windows-runtime"
mkdir -p "$to"
for file in msvcp140.dll msvcp140_1.dll vcruntime140.dll vcruntime140_1.dll; do
  cp "${sets[${#sets[@]}-1]}/$file" "$to/"
done
ls -l "$to"
