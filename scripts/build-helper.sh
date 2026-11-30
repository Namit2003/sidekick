#!/bin/sh
# Build the native helper app (calendar, volume) into native/build/.
set -eu
cd "$(dirname "$0")/.."
APP=native/build/SidekickHelper.app
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS"
cp native/helper/Info.plist "$APP/Contents/"
swiftc -O native/helper/*.swift -o "$APP/Contents/MacOS/sidekick-helper"
codesign --sign - --force "$APP"
echo "built $APP"
