"""Run the server: `uv run python -m sidekick`."""

import logging

import uvicorn

from . import adb, auth, widgets
from .hub import Hub
from .main import PORT, create_app


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    token = auth.load_or_create_token()
    if adb.connect_phone(PORT, token):
        logging.info("phone connected over USB")
    hook_token = auth.load_or_create_hook_token()
    hub = Hub(widgets.COLLECTORS, widgets.ACTIONS)
    uvicorn.run(create_app(token, hub, hook_token), host="127.0.0.1", port=PORT, log_level="warning")


if __name__ == "__main__":
    main()
