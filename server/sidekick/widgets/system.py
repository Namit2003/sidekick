"""CPU, GPU, RAM, temperature, power, battery and network from `macmon pipe` (no sudo).

macmon runs only while a phone is connected. We use only its read-only `pipe` command.
"""

import asyncio
import json
import logging
import shutil
from pathlib import Path
from typing import Any

from ..hub import Hub

TOPIC = "system"
INTERVAL_MS = 2000
log = logging.getLogger(__name__)


def find_macmon() -> str | None:
    # A login agent may not have Homebrew on PATH.
    return shutil.which("macmon") or next(
        (p for p in ("/opt/homebrew/bin/macmon", "/usr/local/bin/macmon") if Path(p).exists()), None
    )


def summarize(m: dict[str, Any]) -> dict[str, Any]:
    mem = m.get("memory") or {}
    temp = m.get("temp") or {}
    pct = lambda ratio: round(ratio * 100) if isinstance(ratio, (int, float)) else None
    return {
        "cpu": pct(m.get("cpu_active_ratio")),
        "gpu": pct(m.get("gpu_active_ratio")),
        "ram_used": mem.get("ram_usage"),
        "ram_total": mem.get("ram_total"),
        "swap_used": mem.get("swap_usage"),
        "cpu_temp": round(temp["cpu_temp_avg"]) if temp.get("cpu_temp_avg") else None,
        "gpu_temp": round(temp["gpu_temp_avg"]) if temp.get("gpu_temp_avg") else None,
        "power": round(m["sys_power"], 1) if m.get("sys_power") else None,
        "chip_power": round(m["chip_power"], 1) if m.get("chip_power") is not None else None,
        "battery": m.get("battery_percent"),
        "charging": bool(m.get("battery_charging")),
        "plugged": bool(m.get("battery_plugged")),
        "net_in": m.get("net_in"),  # bytes/s
        "net_out": m.get("net_out"),
        "fan_rpm": max((f.get("rpm", 0) for f in m.get("fans") or []), default=None),
    }


async def run(hub: Hub) -> None:
    macmon = find_macmon()
    if not macmon:
        log.info("macmon not found; brew install macmon")
        return
    proc = await asyncio.create_subprocess_exec(
        macmon, "pipe", "-i", str(INTERVAL_MS),
        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL,
    )
    try:
        assert proc.stdout
        while line := await proc.stdout.readline():
            try:
                metrics = json.loads(line)
            except ValueError:
                continue
            if isinstance(metrics, dict):
                await hub.publish(TOPIC, summarize(metrics))
        raise ConnectionError(f"macmon exited with {await proc.wait()}")
    finally:
        if proc.returncode is None:
            proc.terminate()
            await proc.wait()
