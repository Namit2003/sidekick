"""Bridge to the native helper app (calendar, volume) over a private Unix socket.

The helper runs only while this collector runs, i.e. while a phone is connected:
it exits as soon as the socket closes.
"""

import asyncio
import json
import logging
import os
from pathlib import Path
from typing import Any

from ..auth import CONFIG_DIR
from ..hub import Hub

APP = Path(__file__).resolve().parents[3] / "native" / "build" / "SidekickHelper.app"
SOCKET = CONFIG_DIR / "helper.sock"
CONNECT_TIMEOUT_S = 30
EVENTS = {"volume", "calendar", "calendar_denied"}
log = logging.getLogger(__name__)

_writer: asyncio.StreamWriter | None = None


async def run(hub: Hub) -> None:
    global _writer
    if not APP.is_dir():
        log.info("helper not built; run scripts/build-helper.sh")
        return

    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    os.chmod(CONFIG_DIR, 0o700)
    SOCKET.unlink(missing_ok=True)
    connected: asyncio.Queue[tuple[asyncio.StreamReader, asyncio.StreamWriter]] = asyncio.Queue()
    server = await asyncio.start_unix_server(
        lambda r, w: connected.put_nowait((r, w)), path=str(SOCKET)
    )
    os.chmod(SOCKET, 0o600)
    writer = None
    try:
        # `open` makes the helper its own app, so macOS asks for Calendar access in its name.
        proc = await asyncio.create_subprocess_exec("open", "-g", "-j", "-n", str(APP), "--args", str(SOCKET))
        await proc.wait()
        reader, writer = await asyncio.wait_for(connected.get(), CONNECT_TIMEOUT_S)
        server.close()  # one helper only
        _writer = writer
        log.info("helper connected")
        while line := await reader.readline():
            try:
                msg = json.loads(line)
            except ValueError:
                continue
            event = msg.get("event") if isinstance(msg, dict) else None
            if event in EVENTS:
                await hub.publish(event, msg.get("data"))
        raise ConnectionError("helper exited")
    finally:
        _writer = None
        if writer:
            writer.close()
        server.close()
        SOCKET.unlink(missing_ok=True)


async def _send(cmd: dict[str, Any]) -> None:
    if _writer is None:
        return
    _writer.write(json.dumps(cmd).encode() + b"\n")
    await _writer.drain()


async def set_volume(hub: Hub, args: dict[str, Any]) -> None:
    level = args.get("level")
    if type(level) in (int, float) and 0 <= level <= 1:
        await _send({"cmd": "volume.set", "level": float(level)})


async def set_mute(hub: Hub, args: dict[str, Any]) -> None:
    muted = args.get("muted")
    if type(muted) is bool:
        await _send({"cmd": "volume.mute", "muted": muted})


ACTIONS = {
    "volume.set": set_volume,
    "volume.mute": set_mute,
}
