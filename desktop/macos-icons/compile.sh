#!/bin/bash
# AppIcon.icon -> the Assets.car that macOS 26 and later take the icon from: orange, black in the dark
# mode, or tinted, as the system is set. Needs Xcode 26 or later; without a Mac that has it, take the
# file from the "macOS icon" workflow. Older systems show icons/icon.icns.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
out=${1:?expected a folder for the result}
mkdir -p "$out"
xcrun actool "$here/AppIcon.icon" --compile "$out" --app-icon AppIcon --platform macosx \
  --minimum-deployment-target 13.0 --output-partial-info-plist "$out/partial.plist" \
  --errors --warnings --notices --output-format human-readable-text
test -s "$out/Assets.car"
