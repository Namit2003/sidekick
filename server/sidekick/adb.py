"""USB link to the phone: watch for it, forward the port, and open the dashboard.

Runs for the server's whole life, so plugging the phone in later just works.
"""

import asyncio
import logging
import shutil
import subprocess
import urllib.parse
from collections.abc import Callable

log = logging.getLogger(__name__)
CHROME = "com.android.chrome"
RETRY_S = 5


def _adb(serial: str, *args: str) -> subprocess.CompletedProcess[str] | None:
    adb = shutil.which("adb")
    if not adb:
        return None
    result = subprocess.run([adb, "-s", serial, *args], capture_output=True, text=True, timeout=10)
    if result.returncode != 0:
        log.warning("adb %s failed: %s", args[0], result.stderr.strip())
        return None
    return result


def installed_app(serial: str) -> str:
    """The installed Sidekick app (a Chrome WebAPK for localhost), else Chrome itself."""
    listing = _adb(serial, "shell", "pm", "list", "packages", "webapk")
    for line in (listing.stdout if listing else "").splitlines():
        pkg = line.removeprefix("package:").strip()
        info = _adb(serial, "shell", "dumpsys", "package", pkg)
        if info and 'Authority: "localhost"' in info.stdout:
            return pkg
    return CHROME


def connect_phone(serial: str, port: int, token: str, build: str = "") -> bool:
    """Forward the phone's localhost:port to the Mac and open the dashboard.

    The build goes in the URL so the phone can't show an old cached page.
    """
    if not _adb(serial, "reverse", f"tcp:{port}", f"tcp:{port}"):
        return False
    query = f"?b={urllib.parse.quote(build.rsplit('/', 1)[-1], safe='')}" if build else ""
    url = f"http://localhost:{port}/{query}#token={token}"
    app = installed_app(serial)
    opened = _adb(serial, "shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", f"'{url}'", "-p", app)
    log.info("phone %s connected over USB (%s)", serial, "app" if app != CHROME else "Chrome")
    return opened is not None


def parse_devices(payload: str) -> set[str]:
    """Serials in the ready ("device") state from one `adb track-devices` update."""
    ready = set()
    for line in payload.splitlines():
        serial, _, state = line.partition("\t")
        if state.strip() == "device":
            ready.add(serial)
    return ready


async def watch(port: int, token: str, build: Callable[[], str] = str) -> None:
    """Connect each phone as soon as it's plugged in (and authorized)."""
    adb = shutil.which("adb")
    if not adb:
        log.warning("adb not found; install android-platform-tools")
        return
    while True:
        proc = await asyncio.create_subprocess_exec(
            adb, "track-devices", stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL
        )
        assert proc.stdout
        ready: set[str] = set()
        try:
            while True:
                size = int(await proc.stdout.readexactly(4), 16)
                now = parse_devices((await proc.stdout.readexactly(size)).decode())
                for serial in sorted(now - ready):
                    await asyncio.to_thread(connect_phone, serial, port, token, build())
                ready = now
        except (asyncio.IncompleteReadError, ValueError):
            log.info("adb stopped; retrying in %ss", RETRY_S)
        finally:
            if proc.returncode is None:
                proc.kill()
                await proc.wait()
        await asyncio.sleep(RETRY_S)
