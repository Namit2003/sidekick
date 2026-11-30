#!/bin/sh
# Start or stop Sidekick in the background. It never starts at login.
#
#   scripts/sidekick.sh start | stop | restart | status
#   scripts/sidekick.sh install-app   # make ~/Applications/Sidekick.app (click to start/stop)
#
# Log: ~/Library/Logs/Sidekick/server.log
set -eu
cd "$(dirname "$0")/.."
REPO=$(pwd)
LABEL=dev.sidekick.server
# Kept outside ~/Library/LaunchAgents on purpose, so macOS doesn't load it at login.
PLIST=$HOME/.config/sidekick/server.plist
LOGDIR=$HOME/Library/Logs/Sidekick
DOMAIN=gui/$(id -u)

running() { launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; }

write_plist() {
  mkdir -p "$LOGDIR" "$(dirname "$PLIST")"
  cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$REPO/server/.venv/bin/python</string>
    <string>-m</string>
    <string>sidekick</string>
  </array>
  <key>WorkingDirectory</key><string>$REPO/server</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>PYTHONUNBUFFERED</key><string>1</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>$LOGDIR/server.log</string>
  <key>StandardErrorPath</key><string>$LOGDIR/server.log</string>
</dict>
</plist>
PLIST
}

case "${1:-}" in
start)
  if running; then echo "already running"; exit 0; fi
  [ -x server/.venv/bin/python ] || (cd server && uv sync)
  [ -f web/dist/index.html ] || (cd web && npm run build)
  write_plist
  launchctl bootstrap "$DOMAIN" "$PLIST"
  echo "started"
  ;;
stop)
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  i=0
  while running && [ $i -lt 20 ]; do sleep 0.5; i=$((i + 1)); done  # bootout finishes in the background
  echo "stopped"
  ;;
restart)
  "$0" stop >/dev/null
  "$0" start
  ;;
status)
  if running; then echo "running"; else echo "stopped"; fi
  ;;
install-app)
  APP=$HOME/Applications/Sidekick.app
  rm -rf "$APP"
  osacompile -o "$APP" <<OSA
set cmd to quoted form of "$REPO/scripts/sidekick.sh"
if (do shell script cmd & " status") is "running" then
  display dialog "Sidekick is running." buttons {"Keep running", "Stop"} default button "Keep running" with title "Sidekick"
  if button returned of result is "Stop" then do shell script cmd & " stop"
else
  do shell script cmd & " start"
  display notification "Plug in your phone to open the dashboard." with title "Sidekick started"
end if
OSA
  # Use the dashboard's icon.
  ICONSET=$(mktemp -d)/sidekick.iconset
  mkdir -p "$ICONSET"
  for s in 16 32 128 256 512; do
    sips -z $s $s web/public/icon-512.png --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
    sips -z $((s * 2)) $((s * 2)) web/public/icon-512.png --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
  done
  iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/applet.icns"
  rm -rf "$(dirname "$ICONSET")"
  touch "$APP"
  echo "made $APP"
  ;;
*)
  sed -n '2,7p' "$0"
  exit 2
  ;;
esac
