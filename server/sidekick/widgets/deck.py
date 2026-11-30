"""Deck allowlist (apps, Shortcuts) from config, and running allowlisted Shortcuts.

Only apps and Shortcuts named in ~/.config/sidekick/config.json can be launched.
The phone sends a bundle ID or Shortcut name; anything not on the list is ignored.
"""

import asyncio
import logging
import re
from typing import Any

from .. import config
from ..hub import Hub

TOPIC = "shortcuts"
MAX_APPS = 12
MAX_SHORTCUTS = 8
SHORTCUT_TIMEOUT_S = 120
BUNDLE_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9.-]{0,254}$")
log = logging.getLogger(__name__)

_running: set[str] = set()
_tasks: set[asyncio.Task] = set()


def _deck(cfg: dict[str, Any]) -> dict[str, Any]:
    deck = cfg.get("deck")
    return deck if isinstance(deck, dict) else {}


def allowed_apps(cfg: dict[str, Any] | None = None) -> list[str]:
    apps = _deck(config.load() if cfg is None else cfg).get("apps")
    if not isinstance(apps, list):
        return []
    return [a for a in apps if isinstance(a, str) and BUNDLE_ID.match(a)][:MAX_APPS]


def allowed_shortcuts(cfg: dict[str, Any] | None = None) -> list[str]:
    names = _deck(config.load() if cfg is None else cfg).get("shortcuts")
    if not isinstance(names, list):
        return []
    return [n for n in names if isinstance(n, str) and 0 < len(n) <= 100 and not n.startswith("-")][:MAX_SHORTCUTS]


async def run(hub: Hub) -> None:
    await hub.publish(TOPIC, allowed_shortcuts())
    await asyncio.Event().wait()  # nothing else to watch


async def run_shortcut(hub: Hub, args: dict[str, Any]) -> None:
    name = args.get("name")
    if name not in allowed_shortcuts() or name in _running:
        return
    _running.add(name)
    task = asyncio.create_task(_run_shortcut(name))  # don't block the phone's connection
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


async def _run_shortcut(name: str) -> None:
    try:
        proc = await asyncio.create_subprocess_exec(
            "/usr/bin/shortcuts", "run", name,
            stdin=asyncio.subprocess.DEVNULL,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.DEVNULL,
        )
        try:
            await asyncio.wait_for(proc.wait(), SHORTCUT_TIMEOUT_S)
        except asyncio.TimeoutError:
            proc.kill()
            log.warning("shortcut timed out: %s", name)
    finally:
        _running.discard(name)


ACTIONS = {"shortcut.run": run_shortcut}
