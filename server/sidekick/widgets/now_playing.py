"""Now Playing for any app (YouTube Music, Spotify, ...) via mediaremote-adapter.

Runs the adapter's `stream` command while a phone is connected and merges its diffs.
Controls go through the adapter's `send` command with fixed command numbers,
and seeking through its `seek` command.
"""

import asyncio
import json
import logging
import math
from pathlib import Path
from typing import Any

from ..hub import Hub
from . import helper

NATIVE = Path(__file__).resolve().parents[3] / "native"
SCRIPT = NATIVE / "mediaremote-adapter" / "bin" / "mediaremote-adapter.pl"
FRAMEWORK = NATIVE / "build" / "MediaRemoteAdapter.framework"
PERL = "/usr/bin/perl"
TOPIC = "now_playing"
log = logging.getLogger(__name__)

# MediaRemote command IDs (kMRTogglePlayPause, kMRNextTrack, kMRPreviousTrack)
COMMANDS = {"media.toggle": 2, "media.next": 4, "media.prev": 5}


def merge(state: dict[str, Any], msg: dict[str, Any]) -> dict[str, Any]:
    """Apply one adapter `stream` message to the current raw state."""
    payload = msg.get("payload") or {}
    if not msg.get("diff"):
        return dict(payload)
    merged = {**state, **payload}
    return {k: v for k, v in merged.items() if v is not None}


def summarize(raw: dict[str, Any]) -> dict[str, Any] | None:
    """What the phone needs. None when nothing is playing."""
    if not raw.get("title"):
        return None
    art, mime = raw.get("artworkData"), raw.get("artworkMimeType")
    micros = lambda key: raw[key] / 1e6 if isinstance(raw.get(key), (int, float)) else None
    return {
        "title": raw["title"],
        "artist": raw.get("artist") or "",
        "album": raw.get("album") or "",
        "playing": bool(raw.get("playing")),
        "duration": micros("durationMicros"),
        "elapsed": micros("elapsedTimeMicros"),
        "timestamp": micros("timestampEpochMicros"),
        "artwork": f"data:{mime};base64,{art}" if art and mime else None,
    }


async def run(hub: Hub) -> None:
    if not FRAMEWORK.is_dir():
        log.info("adapter not built; run scripts/build-native.sh")
        return
    proc = await asyncio.create_subprocess_exec(
        PERL, str(SCRIPT), str(FRAMEWORK), "stream", "--micros", "--debounce=100",
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
        limit=4 * 1024 * 1024,  # artwork lines can be large
    )
    raw: dict[str, Any] = {}
    try:
        assert proc.stdout
        while line := await proc.stdout.readline():
            try:
                msg = json.loads(line)
            except ValueError:
                continue
            if isinstance(msg, dict) and msg.get("type") == "data":
                raw = merge(raw, msg)
                summary = summarize(raw)
                await hub.publish(TOPIC, summary)
                await helper.set_audio(hub, bool(summary and summary["playing"]))
        raise ConnectionError(f"adapter exited with {await proc.wait()}")
    finally:
        await helper.set_audio(hub, False)
        if proc.returncode is None:
            proc.terminate()
            await proc.wait()


async def _adapter(*args: str) -> None:
    if not FRAMEWORK.is_dir():
        return
    proc = await asyncio.create_subprocess_exec(
        PERL, str(SCRIPT), str(FRAMEWORK), *args,
        stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL,
    )
    await asyncio.wait_for(proc.wait(), 5)


def _action(command: int):
    async def handler(hub: Hub, args: dict[str, Any]) -> None:
        await _adapter("send", str(command))

    return handler


def seek_micros(hub: Hub, args: dict[str, Any]) -> int | None:
    """The position to seek to, in microseconds, or None when the request isn't valid.
    Clamped to the current track's length when it is known."""
    position = args.get("position")
    if type(position) not in (int, float) or not math.isfinite(position) or position < 0:
        return None
    track = (hub.latest.get(TOPIC) or {}).get("data")
    if not track:
        return None  # nothing to seek in
    if track.get("duration"):
        position = min(position, track["duration"])
    return int(position * 1e6)


async def seek(hub: Hub, args: dict[str, Any]) -> None:
    micros = seek_micros(hub, args)
    if micros is not None:
        await _adapter("seek", str(micros))


ACTIONS = {**{action_id: _action(cmd) for action_id, cmd in COMMANDS.items()}, "media.seek": seek}
