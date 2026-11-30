"""Countdown timers kept on the Mac so they survive phone reloads.

The phone computes the remaining time from `ends_at` and shows the alert.
"""

import itertools
import time
from typing import Any

from ..hub import Hub

TOPIC = "timers"
MAX_MINUTES = 180
MAX_TIMERS = 5
MAX_LABEL = 20

_timers: dict[int, dict[str, Any]] = {}
_ids = itertools.count(1)


async def run(hub: Hub) -> None:
    await _publish(hub)


async def _publish(hub: Hub) -> None:
    await hub.publish(TOPIC, sorted(_timers.values(), key=lambda t: t["id"]))


def _timer(args: dict[str, Any]) -> dict[str, Any] | None:
    tid = args.get("id")
    return _timers.get(tid) if type(tid) is int else None


async def start(hub: Hub, args: dict[str, Any]) -> None:
    minutes = args.get("minutes")
    label = args.get("label", "")
    if not (type(minutes) is int and 1 <= minutes <= MAX_MINUTES):
        return
    if not isinstance(label, str) or len(_timers) >= MAX_TIMERS:
        return
    tid = next(_ids)
    seconds = minutes * 60
    _timers[tid] = {
        "id": tid,
        "label": label[:MAX_LABEL],
        "duration": seconds,
        "ends_at": time.time() + seconds,  # None while paused
        "remaining": None,  # seconds left while paused
    }
    await _publish(hub)


async def pause(hub: Hub, args: dict[str, Any]) -> None:
    t = _timer(args)
    if t and t["ends_at"] is not None:
        t["remaining"] = max(0.0, t["ends_at"] - time.time())
        t["ends_at"] = None
        await _publish(hub)


async def resume(hub: Hub, args: dict[str, Any]) -> None:
    t = _timer(args)
    if t and t["ends_at"] is None:
        t["ends_at"] = time.time() + t["remaining"]
        t["remaining"] = None
        await _publish(hub)


async def cancel(hub: Hub, args: dict[str, Any]) -> None:
    t = _timer(args)
    if t:
        del _timers[t["id"]]
        await _publish(hub)


ACTIONS = {
    "timer.start": start,
    "timer.pause": pause,
    "timer.resume": resume,
    "timer.cancel": cancel,
}
