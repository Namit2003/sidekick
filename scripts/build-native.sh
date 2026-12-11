#!/bin/sh
# Build native parts into native/build/:
#   SidekickHelper.app          calendar, volume, mic, deck actions, music spectrum (our Swift code)
#   MediaRemoteAdapter.framework  Now Playing (pinned submodule, reviewed)
set -eu
cd "$(dirname "$0")/.."
OUT=native/build
mkdir -p "$OUT"

# Rebuilding changes the signature, which makes macOS ask for Calendar access again,
# so only rebuild when the sources changed.
APP=$OUT/SidekickHelper.app
BIN=$APP/Contents/MacOS/sidekick-helper
if [ -f "$BIN" ] && [ -z "$(find native/helper -newer "$BIN")" ]; then
  echo "up to date $APP"
else
  rm -rf "$APP"
  mkdir -p "$APP/Contents/MacOS"
  cp native/helper/Info.plist "$APP/Contents/"
  swiftc -O native/helper/*.swift -o "$BIN"
  codesign --sign - --force "$APP"
  echo "built $APP"
fi

git submodule update --init native/mediaremote-adapter
cmake -S native/mediaremote-adapter -B "$OUT/mediaremote-adapter" -DCMAKE_BUILD_TYPE=Release >/dev/null
cmake --build "$OUT/mediaremote-adapter" --target MediaRemoteAdapter >/dev/null
rm -rf "$OUT/MediaRemoteAdapter.framework"
cp -R "$OUT/mediaremote-adapter/MediaRemoteAdapter.framework" "$OUT/"
echo "built $OUT/MediaRemoteAdapter.framework"
