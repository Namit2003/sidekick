# Sidekick

Got a spare Android phone in a drawer? Turn it into a desk dashboard for your Mac.



https://github.com/user-attachments/assets/dc249154-7496-4dc4-96b4-bb7ed1a7baec



Plug the phone in with a USB cable, stand it next to your screen, and swipe between three pages:

- **Home**: clock, weather, what's playing, volume, calendar and timers.
- **Dev**: Mac stats (CPU, memory, temperature, power), plus Claude Code and Codex usage and alerts.
- **Deck**: buttons to open apps, control music, mute the mic, lock the Mac and run Shortcuts.

Everything stays on your Mac and the USB cable. Nothing is exposed to your network.

## What you need

- A Mac with Apple Silicon.
- An Android phone with Chrome and [USB debugging](https://developer.android.com/studio/debug/dev-options) turned on.
- These tools:
  ```sh
  xcode-select --install
  brew install android-platform-tools macmon cmake uv node
  ```

## Setup

```sh
git clone --recurse-submodules <repo-url> sidekick
cd sidekick

# Build everything
(cd server && uv sync)
(cd web && npm install && npm run build)
scripts/build-native.sh

# Add your settings
mkdir -p ~/.config/sidekick
cp server/config.example.json ~/.config/sidekick/config.json
```

Open `~/.config/sidekick/config.json` and set:

- **`weather`**: your latitude and longitude.
- **`deck.apps`**: the apps to show. Find an app's ID with `mdls -name kMDItemCFBundleIdentifier -raw "/Applications/Safari.app"`.
- **`deck.shortcuts`**: the names of Shortcuts you want as buttons.
- **`display`**: when the screen dims at night.

## Use it

```sh
scripts/sidekick.sh start    # also: stop, restart, status
```

Plug in your phone and the dashboard opens on it. The first time:

1. In Chrome's menu, tap **Install**, so it opens full screen like an app.
2. On the Mac, allow **SidekickHelper** to access your Calendar.
3. When music first plays, allow **SidekickHelper** to record system audio (macOS 14.2 or later). The progress bar uses it to move with the music. The audio stays on the Mac. Only 64 level numbers a frame go to the phone, and only while something is playing. Each new song gets a random style of the five; tap the progress bar to switch styles yourself, or drag it sideways to seek.

To get a clickable app that starts and stops Sidekick, run `scripts/sidekick.sh install-app`. It adds `Sidekick.app` to `~/Applications`.

### Claude Code and Codex alerts (optional)

```sh
python3 scripts/install-hooks.py
```

This shows alerts on the phone when Claude Code or Codex needs your permission or finishes a task. It keeps your existing settings. Undo it with `--uninstall`.

## Is it safe?

- The server only listens on your Mac (`127.0.0.1`). The phone reaches it through the USB cable.
- The phone needs a pairing token, and it can only press buttons you've set up. It can't run commands on your Mac.
- No root or admin rights are needed. The only internet request is for weather.
- Prompts, code and files from Claude Code and Codex are never read or shown.

## Making changes

- **Dashboard (`web/`):** run `cd web && npm run build`. The phone updates the next time it connects.
- **Server (`server/`):** run `scripts/sidekick.sh restart`.
- **Tests:** `cd server && uv run pytest`
- **Log:** `~/Library/Logs/Sidekick/server.log`

## Credits

[mediaremote-adapter](https://github.com/ungive/mediaremote-adapter) (Now Playing), [macmon](https://github.com/vladkens/macmon) (Mac stats), [Open-Meteo](https://open-meteo.com) (weather).
