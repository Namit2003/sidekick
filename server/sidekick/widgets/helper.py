"""Bridge to the native helper app (calendar, volume, mic, deck, music spectrum) over a
private Unix socket.

The helper runs only while this collector runs, i.e. while a phone is connected:
it exits as soon as the socket closes. Its audio tap runs only while media is playing.
"""

import asyncio
import json
import logging
import os
from pathlib import Path
from typing import Any

from ..auth import CONFIG_DIR
from ..hub import Hub
from . import deck

APP = Path(__file__).resolve().parents[3] / "native" / "build" / "SidekickHelper.app"
SOCKET = CONFIG_DIR / "helper.sock"
CONNECT_TIMEOUT_S = 30
MAX_LINE = 2 * 1024 * 1024  # app icons arrive as one line
EVENTS = {"volume", "mic", "calendar", "calendar_denied", "apps", "audio"}
AUDIO = "audio"
log = logging.getLogger(__name__)

_writer: asyncio.StreamWriter | None = None
_audio_wanted = False


async def run(hub: Hub) -> None:
    global _writer
    if not APP.is_dir():
        log.info("helper not built; run scripts/build-native.sh")
        return

    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    os.chmod(CONFIG_DIR, 0o700)
    SOCKET.unlink(missing_ok=True)
    connected: asyncio.Queue[tuple[asyncio.StreamReader, asyncio.StreamWriter]] = asyncio.Queue()
    taken = False

    def accept(r: asyncio.StreamReader, w: asyncio.StreamWriter) -> None:
        # One helper only. A helper launched for an earlier, cancelled run can still connect
        # here after a quick phone reconnect: close any extra so it exits instead of lingering.
        # Keep listening until the end, too: macOS leaves a connection that is still waiting
        # in a closed listener's backlog open, so that helper would wait forever.
        if taken or not connected.empty():
            w.close()
        else:
            connected.put_nowait((r, w))

    server = await asyncio.start_unix_server(accept, path=str(SOCKET), limit=MAX_LINE)
    os.chmod(SOCKET, 0o600)
    writer = None
    try:
        # `open` makes the helper its own app, so macOS asks for Calendar access in its name.
        proc = await asyncio.create_subprocess_exec("open", "-g", "-j", "-n", str(APP), "--args", str(SOCKET))
        await proc.wait()
        reader, writer = await asyncio.wait_for(connected.get(), CONNECT_TIMEOUT_S)
        taken = True
        _writer = writer
        log.info("helper connected")
        await _send({"cmd": "apps.info", "ids": deck.allowed_apps()})
        if _audio_wanted:
            await _send({"cmd": "audio.start"})
        while line := await reader.readline():
            try:
                msg = json.loads(line)
            except ValueError:
                continue
            event = msg.get("event") if isinstance(msg, dict) else None
            if event == AUDIO and not _audio_wanted:
                continue  # a frame still in flight after audio.stop
            if event in EVENTS:
                await hub.publish(event, msg.get("data"))
        raise ConnectionError("helper exited")
    finally:
        _writer = None
        hub.latest.pop(AUDIO, None)
        if writer:
            writer.close()
        while not connected.empty():  # connected, but we were cancelled before taking it
            connected.get_nowait()[1].close()
        server.close()
        SOCKET.unlink(missing_ok=True)


async def _send(cmd: dict[str, Any]) -> None:
    if _writer is None:
        return
    _writer.write(json.dumps(cmd).encode() + b"\n")
    await _writer.drain()


async def set_audio(hub: Hub, on: bool) -> None:
    """Run the helper's audio tap only while media is playing. Server-side only:
    the phone cannot turn capture on."""
    global _audio_wanted
    if on == _audio_wanted:
        return
    _audio_wanted = on
    try:
        await _send({"cmd": "audio.start" if on else "audio.stop"})
    except OSError:
        pass  # helper going away; it stops capturing when it exits
    if not on:
        await hub.publish(AUDIO, None)


async def set_volume(hub: Hub, args: dict[str, Any]) -> None:
    level = args.get("level")
    if type(level) in (int, float) and 0 <= level <= 1:
        await _send({"cmd": "volume.set", "level": float(level)})


async def set_mute(hub: Hub, args: dict[str, Any]) -> None:
    muted = args.get("muted")
    if type(muted) is bool:
        await _send({"cmd": "volume.mute", "muted": muted})


async def set_mic_mute(hub: Hub, args: dict[str, Any]) -> None:
    muted = args.get("muted")
    if type(muted) is bool:
        await _send({"cmd": "mic.mute", "muted": muted})


async def open_app(hub: Hub, args: dict[str, Any]) -> None:
    app = args.get("id")
    if app in deck.allowed_apps():
        await _send({"cmd": "app.open", "id": app})


async def lock_screen(hub: Hub, args: dict[str, Any]) -> None:
    await _send({"cmd": "screen.lock"})


ACTIONS = {
    "volume.set": set_volume,
    "volume.mute": set_mute,
    "mic.mute": set_mic_mute,
    "app.open": open_app,
    "screen.lock": lock_screen,
}
