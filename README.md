# Sidekick

Turn an old Android phone into a desk companion for your Mac. The phone sits in landscape next to your screen and shows a minimal, OLED-friendly dashboard. It's connected over USB, and nothing goes over the network.

Swipe between three pages:

- **Home**: clock, weather, Now Playing (any app, including web apps), volume, upcoming calendar events, timers.
- **Dev**: CPU/GPU/RAM, temperatures, power, fans and network, plus Claude Code and Codex sessions, quotas and alerts ("needs permission", "finished").
- **Deck**: app launcher, media and volume, mic mute, screen lock and your Shortcuts.

The screen shifts a few pixels every minute to avoid burn-in, and dims at night. Tap it to brighten it for a minute.

## How it works

```
Android phone (Chrome web app)  ──USB / adb reverse──▶  Mac: Python server on 127.0.0.1:8765
                                                          ├─ Swift helper (calendar, volume, mic, apps, lock)
                                                          ├─ mediaremote-adapter (Now Playing)
                                                          ├─ macmon (system stats)
                                                          └─ Claude Code / Codex hooks (alerts, quota)
```

- **Server:** Python with FastAPI and one authenticated WebSocket.
- **Dashboard:** React and TypeScript, built with Vite. It's served by the server and installed on the phone as a full-screen web app.
- **Connection:** `adb reverse` makes the phone's `localhost:8765` reach the Mac over USB. That counts as a secure context, so the screen can stay awake.

## Security

- The server listens only on `127.0.0.1`, so nothing on your network can reach it.
- **Pairing:** the phone gets a pairing token over adb, and every WebSocket connection must present it. Browser pages from other origins are rejected.
- **Actions:** the phone can only send a fixed list of action IDs. Apps and Shortcuts must be listed in your config. There is no remote shell and no arbitrary commands.
- **No privileges:** no sudo, no root, no telemetry. The only internet request is weather (Open-Meteo, location rounded to ~10 km).
- **Agent data:** the phone gets summaries only: project name, status and quota. Prompts, code and file contents are never read or sent.
- **Hooks:** agent hooks only notify. They never block Claude Code or Codex, and they give up within a second if the server is off.
- **Native code:** the helper is our own small Swift app. It's ad-hoc signed and runs only while the server is running.
- **Third-party code:** mediaremote-adapter is a pinned git submodule.

## Requirements

- **Mac:** Apple Silicon, recent macOS, Xcode Command Line Tools (`xcode-select --install`).
- **Homebrew packages:** `brew install android-platform-tools macmon cmake uv node`
- **Phone:** Android with Chrome and [USB debugging](https://developer.android.com/studio/debug/dev-options) turned on.

The layout is tuned for a large phone in landscape (about 830×380 CSS px). Other sizes work but may need CSS tweaks. iPhone isn't supported, because it has no adb.

## Setup

```sh
git clone --recurse-submodules <repo-url> sidekick
cd sidekick

# 1. Build
(cd server && uv sync)
(cd web && npm install && npm run build)
scripts/build-native.sh

# 2. Configure (location, Deck apps, Shortcuts, night dimming)
mkdir -p ~/.config/sidekick
cp server/config.example.json ~/.config/sidekick/config.json
chmod 600 ~/.config/sidekick/config.json
$EDITOR ~/.config/sidekick/config.json

# 3. Start the server, then plug in the phone
scripts/sidekick.sh start
```

When the phone is plugged in and USB debugging is allowed, Sidekick opens the dashboard on it automatically. On the first run:

1. In Chrome, open the menu and choose **Install** (not "Create shortcut"), so it runs full screen.
2. macOS asks to give **SidekickHelper** access to Calendar. Allow it to see events. Calendars linked in Calendar.app, such as Google, are included.

### Claude Code and Codex hooks (optional)

These hooks power the alerts and the Claude quota:

```sh
python3 scripts/install-hooks.py --dry-run   # preview
python3 scripts/install-hooks.py             # install (existing hooks are kept, a backup is made)
python3 scripts/install-hooks.py --uninstall # remove only Sidekick's entries
```

If you have no Claude status line, a silent one is added that passes your quota to Sidekick. If you already have one, it's left alone, and Claude quota won't show.

## Configuration

`~/.config/sidekick/config.json`:

| Key | Meaning |
| --- | --- |
| `weather.latitude`, `weather.longitude` | Your location. It's rounded before being sent. |
| `deck.apps` | Bundle IDs to show on the Deck (max 12). Find one with `mdls -name kMDItemCFBundleIdentifier -raw /Applications/App.app` |
| `deck.shortcuts` | Names of Shortcuts the phone may run (max 8) |
| `display.dim_from`, `display.dim_to` | Night dimming hours, `HH:MM` |
| `display.dim_level` | Brightness while dimmed, from `0.05` to `1` (`1` turns dimming off) |

Restart the server after changing config.

## Everyday use

```sh
scripts/sidekick.sh start | stop | restart | status
scripts/sidekick.sh install-app   # adds ~/Applications/Sidekick.app: click to start/stop
```

- **Running:** the server runs in the background and never starts at login on its own.
- **Log:** `~/Library/Logs/Sidekick/server.log`

After changing the dashboard, run `cd web && npm run build`. The phone reloads to the new build the next time it connects. After changing server code, run `scripts/sidekick.sh restart`.

## Development

```sh
cd server && uv run pytest     # tests
cd server && uv run python -m sidekick   # run in the foreground
```

Project layout:

- `server/sidekick/`: the app, auth, and the hub that runs collectors only while a phone is connected.
- `server/sidekick/widgets/`: one module per data source or action group.
- `web/src/`: pages, widgets and the socket client.
- `native/helper/`: the Swift helper.
- `hooks/`: the agent hook script.
- `scripts/`: build, start/stop and hook installer.

## Credits

- [mediaremote-adapter](https://github.com/ungive/mediaremote-adapter) for Now Playing.
- [macmon](https://github.com/vladkens/macmon) for Apple Silicon stats.
- [Open-Meteo](https://open-meteo.com) for weather.
