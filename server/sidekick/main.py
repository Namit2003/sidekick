"""FastAPI app: serves the built dashboard and one authenticated WebSocket."""

import asyncio
import json
import re
from collections.abc import Awaitable, Callable
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles

from . import auth
from .hub import Hub
from .widgets import agents

PORT = 8765
WEB_DIST = Path(__file__).resolve().parents[2] / "web" / "dist"
AUTH_TIMEOUT_S = 5
MAX_HOOK_BYTES = 256 * 1024


def current_build(web_dist: Path) -> str:
    """The built app's script path; it changes with every web build."""
    try:
        match = re.search(r'src="(/assets/[^"]+\.js)"', (web_dist / "index.html").read_text())
    except OSError:
        return ""
    return match.group(1) if match else ""


class WebFiles(StaticFiles):
    """Built dashboard. index.html is always re-checked so a new build shows up on reload;
    hashed files under assets/ can be cached."""

    async def get_response(self, path: str, scope):  # type: ignore[override]
        response = await super().get_response(path, scope)
        if not path.startswith("assets/"):
            response.headers["Cache-Control"] = "no-cache"
        return response


def create_app(
    token: str,
    hub: Hub,
    hook_token: str = "",
    web_dist: Path = WEB_DIST,
    background: Callable[[], Awaitable[None]] | None = None,
) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        task = asyncio.create_task(background()) if background else None
        yield
        if task:
            task.cancel()

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)

    @app.post("/hooks/{agent}/{kind}")
    async def hook(agent: str, kind: str, request: Request) -> Response:
        # Hooks come from curl on this Mac: no browser Origin, and they carry the hook token.
        if request.headers.get("origin") is not None or not hook_token:
            return Response(status_code=403)
        if not auth.token_ok(request.headers.get(auth.HOOK_HEADER), hook_token):
            return Response(status_code=403)
        body = await request.body()
        if len(body) > MAX_HOOK_BYTES:
            return Response(status_code=413)
        try:
            data = json.loads(body)
        except ValueError:
            return Response(status_code=400)
        if not isinstance(data, dict) or not agents.ingest(agent, kind, data):
            return Response(status_code=404)
        return Response(status_code=204)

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

        hello = {"version": "0.1.0", "build": current_build(web_dist)}
        await websocket.send_json({"topic": "hello", "data": hello, "ts": 0})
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
        app.mount("/", WebFiles(directory=web_dist, html=True), name="web")

    return app
