#!/bin/sh
# Start Sidekick at login (a LaunchAgent: runs as you, no root), or stop doing so.
#
#   scripts/autostart.sh install     # start now and at every login
#   scripts/autostart.sh uninstall   # stop and remove
#   scripts/autostart.sh restart     # pick up new server code
#
# Log: ~/Library/Logs/Sidekick/server.log
set -eu
cd "$(dirname "$0")/.."
REPO=$(pwd)
LABEL=dev.sidekick.server
PLIST=$HOME/Library/LaunchAgents/$LABEL.plist
LOGDIR=$HOME/Library/Logs/Sidekick
DOMAIN=gui/$(id -u)

case "${1:-}" in
install)
  [ -x server/.venv/bin/python ] || (cd server && uv sync --no-dev)
  [ -f web/dist/index.html ] || (cd web && npm run build)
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
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  launchctl bootstrap "$DOMAIN" "$PLIST"
  echo "installed: Sidekick starts at login (log: $LOGDIR/server.log)"
  ;;
uninstall)
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"
  echo "removed"
  ;;
restart)
  launchctl kickstart -k "$DOMAIN/$LABEL"
  echo "restarted"
  ;;
*)
  sed -n '2,8p' "$0"
  exit 2
  ;;
esac
