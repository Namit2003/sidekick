"""Pairing token and origin checks for the phone connection."""

import hmac
import os
import secrets
from pathlib import Path

CONFIG_DIR = Path.home() / ".config" / "sidekick"
TOKEN_FILE = CONFIG_DIR / "token"


def load_or_create_token(path: Path = TOKEN_FILE) -> str:
    """Return the pairing token, creating it (mode 0600) on first run."""
    if path.exists():
        return path.read_text().strip()
    path.parent.mkdir(parents=True, exist_ok=True)
    token = secrets.token_urlsafe(32)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write(token)
    return token


def token_ok(given: object, expected: str) -> bool:
    return isinstance(given, str) and hmac.compare_digest(given, expected)


def origin_ok(origin: str | None, port: int) -> bool:
    return origin in (f"http://localhost:{port}", f"http://127.0.0.1:{port}")
