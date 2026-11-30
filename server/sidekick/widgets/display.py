"""Display settings for the phone: night dimming hours and level (config "display")."""

import asyncio
import re
from typing import Any

from .. import config
from ..hub import Hub

TOPIC = "display"
DEFAULTS = {"dim_from": "23:00", "dim_to": "07:00", "dim_level": 0.3}
HHMM = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


def settings(cfg: dict[str, Any]) -> dict[str, Any]:
    raw = cfg.get("display")
    raw = raw if isinstance(raw, dict) else {}
    out = dict(DEFAULTS)
    for key in ("dim_from", "dim_to"):
        if isinstance(raw.get(key), str) and HHMM.match(raw[key]):
            out[key] = raw[key]
    level = raw.get("dim_level")
    if type(level) in (int, float) and 0.05 <= level <= 1:
        out["dim_level"] = level
    return out


async def run(hub: Hub) -> None:
    await hub.publish(TOPIC, settings(config.load()))
    await asyncio.Event().wait()
