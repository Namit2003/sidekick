"""Run the server: `uv run python -m sidekick`."""

import logging

import uvicorn

from . import adb, auth, widgets
from .hub import Hub
from .main import PORT, WEB_DIST, create_app, current_build


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    token = auth.load_or_create_token()
    hook_token = auth.load_or_create_hook_token()
    hub = Hub(widgets.COLLECTORS, widgets.ACTIONS)
    app = create_app(token, hub, hook_token, background=lambda: adb.watch(PORT, token, lambda: current_build(WEB_DIST)))
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")


if __name__ == "__main__":
    main()
