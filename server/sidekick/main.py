"""FastAPI app: serves the built dashboard and one authenticated WebSocket."""

import asyncio
import json
from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles

from . import auth
from .hub import Hub

PORT = 8765
WEB_DIST = Path(__file__).resolve().parents[2] / "web" / "dist"
AUTH_TIMEOUT_S = 5


def create_app(token: str, hub: Hub, web_dist: Path = WEB_DIST) -> FastAPI:
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @app.websocket("/ws")
    async def ws(websocket: WebSocket) -> None:
        if not auth.origin_ok(websocket.headers.get("origin"), PORT):
            await websocket.close(code=1008)
            return
        await websocket.accept()
        # First message must be {"type": "auth", "token": "..."}.
        try:
            first = json.loads(
                await asyncio.wait_for(websocket.receive_text(), AUTH_TIMEOUT_S)
            )
        except (asyncio.TimeoutError, ValueError, WebSocketDisconnect):
            await websocket.close(code=1008)
            return
        if not (isinstance(first, dict) and auth.token_ok(first.get("token"), token)):
            await websocket.close(code=1008)
            return

        await websocket.send_json({"topic": "hello", "data": {"version": "0.1.0"}, "ts": 0})
        await hub.add(websocket)
        try:
            while True:
                try:
                    msg = json.loads(await websocket.receive_text())
                except ValueError:
                    continue
                if isinstance(msg, dict) and msg.get("type") == "action":
                    await hub.run_action(msg.get("id"), msg.get("args"))
        except WebSocketDisconnect:
            pass
        finally:
            hub.remove(websocket)

    if web_dist.is_dir():
        app.mount("/", StaticFiles(directory=web_dist, html=True), name="web")

    return app
