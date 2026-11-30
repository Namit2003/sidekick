#!/bin/sh
# Forwards a Claude Code / Codex hook event (or Claude's status line input) to the local
# Sidekick server. Notify-only: prints nothing, always exits 0, never blocks the agent,
# and gives up after 1 second if Sidekick is not running.
#
# Usage: sidekick-hook.sh claude|codex event|statusline   (JSON on stdin)

AGENT=$1
KIND=$2
HEADER_FILE="$HOME/.config/sidekick/hook-token"   # "X-Sidekick-Token: ..." (0600)

if [ -r "$HEADER_FILE" ]; then
  curl --silent --max-time 1 --output /dev/null \
    --header "Content-Type: application/json" --header "@$HEADER_FILE" \
    --data-binary @- "http://127.0.0.1:8765/hooks/$AGENT/$KIND" 2>/dev/null
else
  cat >/dev/null
fi
exit 0
