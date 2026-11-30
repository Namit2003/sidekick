"""User config from ~/.config/sidekick/config.json (see config.example.json)."""

import json
import logging
from typing import Any

from .auth import CONFIG_DIR

CONFIG_FILE = CONFIG_DIR / "config.json"
log = logging.getLogger(__name__)


def load() -> dict[str, Any]:
    try:
        data = json.loads(CONFIG_FILE.read_text())
    except FileNotFoundError:
        return {}
    except ValueError as e:
        log.error("invalid %s: %s", CONFIG_FILE, e)
        return {}
    return data if isinstance(data, dict) else {}
