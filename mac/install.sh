#!/bin/bash
set -euo pipefail

# Only the extension with this ID will be allowed to start the helper.
extension_id=${1:-}
if [[ ! "$extension_id" =~ ^[a-p]{32}$ ]]; then
  echo "Usage: $0 <32-character extension ID from brave://extensions>" >&2
  exit 2
fi

script_dir="$(cd "$(dirname "$0")" && pwd)"
app="$HOME/Applications/Reference PiP.app"
# Build and sign the app in a temporary folder before installing it.
staging="$(mktemp -d)"
trap 'rm -rf "$staging"' EXIT
bundle="$staging/Reference PiP.app"
mkdir -p "$bundle/Contents/MacOS"
# Build for this Mac’s processor and set macOS 13 as the oldest supported version.
xcrun swiftc -target "$(uname -m)-apple-macosx13.0" -module-cache-path "$staging/module-cache" \
  -O "$script_dir/Viewer.swift" -o "$bundle/Contents/MacOS/ReferencePiP"
cp "$script_dir/Info.plist" "$bundle/Contents/Info.plist"
codesign --force --sign - "$bundle"
# Protect a different app that happens to have the same filename.
if [[ -e "$app" || -L "$app" ]]; then
  if [[ -L "$app" ]] ||
     [[ "$(plutil -extract CFBundleIdentifier raw -o - "$app/Contents/Info.plist" 2>/dev/null)" != "com.referencepip.viewer" ]]; then
    echo "Refusing to replace an unrelated app at $app" >&2
    exit 1
  fi
fi
mkdir -p "$HOME/Applications"
ditto "$bundle" "$app"

/usr/bin/python3 - "$app" "$extension_id" <<'PY'
import json
from pathlib import Path
import sys
import tempfile

app, extension_id = sys.argv[1:]
name = "com.referencepip.viewer"
registration = {
    "name": name,
    "description": "Reference PiP local viewer",
    "type": "stdio",
    "path": str(Path(app, "Contents/MacOS/ReferencePiP")),
    "allowed_origins": [f"chrome-extension://{extension_id}/"],
}
# Register the helper where Brave and Chrome look for local programs.
support = Path.home() / "Library/Application Support"
for browser in ("BraveSoftware/Brave-Browser", "Google/Chrome"):
    directory = support / browser / "NativeMessagingHosts"
    directory.mkdir(parents=True, exist_ok=True)
    # Write the whole registration before replacing the existing file.
    with tempfile.NamedTemporaryFile(mode="w", dir=directory, delete=False) as temp:
        staged = Path(temp.name)
        json.dump(registration, temp, indent=2)
        temp.write("\n")
    try:
        staged.replace(directory / (name + ".json"))
    finally:
        staged.unlink(missing_ok=True)
PY
echo "Installed Reference PiP. Restart Brave if it cannot find the viewer."
