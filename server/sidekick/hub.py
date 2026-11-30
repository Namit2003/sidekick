"""Connects widgets to phones: broadcasts topic updates, dispatches allowlisted actions.

Collectors run only while at least one phone is connected.
"""

import asyncio
import logging
import time
from collections.abc import Awaitable, Callable
from typing import Any

from fastapi import WebSocket

log = logging.getLogger(__name__)

RESTART_DELAY_S = 10


class Hub:
    def __init__(
        self,
        collectors: list[Callable[["Hub"], Awaitable[None]]],
        actions: dict[str, Callable[["Hub", dict[str, Any]], Awaitable[None]]],
    ) -> None:
        self.collectors = collectors
        self.actions = actions
        self.clients: set[WebSocket] = set()
        self.latest: dict[str, dict[str, Any]] = {}
        self._tasks: list[asyncio.Task[None]] = []

    async def publish(self, topic: str, data: Any) -> None:
        prev = self.latest.get(topic)
        if prev is not None and prev["data"] == data:
            return  # nothing changed; never re-broadcast duplicates
        msg = {"topic": topic, "data": data, "ts": time.time()}
        self.latest[topic] = msg
        for ws in list(self.clients):
            try:
                await ws.send_json(msg)
            except Exception:
                self.clients.discard(ws)

    async def add(self, ws: WebSocket) -> None:
        self.clients.add(ws)
        for msg in list(self.latest.values()):
            await ws.send_json(msg)
        if len(self.clients) == 1 and not self._tasks:
            self._tasks = [asyncio.create_task(self._supervise(c)) for c in self.collectors]

    def remove(self, ws: WebSocket) -> None:
        self.clients.discard(ws)
        if not self.clients:
            for task in self._tasks:
                task.cancel()
            self._tasks = []

    async def run_action(self, action_id: object, args: object) -> None:
        handler = self.actions.get(action_id) if isinstance(action_id, str) else None
        if handler is None:
            log.warning("rejected unknown action %r", action_id)
            return
        try:
            await handler(self, args if isinstance(args, dict) else {})
        except Exception:
            log.exception("action %s failed", action_id)

    async def _supervise(self, collector: Callable[["Hub"], Awaitable[None]]) -> None:
        name = getattr(collector, "__module__", repr(collector))
        while True:
            try:
                await collector(self)
                return
            except asyncio.CancelledError:
                raise
            except Exception:
                log.exception("collector %s crashed; restarting in %ss", name, RESTART_DELAY_S)
                await asyncio.sleep(RESTART_DELAY_S)
