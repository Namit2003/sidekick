"""USB link to the phone: port reverse and opening the dashboard."""

import logging
import shutil
import subprocess

log = logging.getLogger(__name__)


def _adb(*args: str) -> bool:
    adb = shutil.which("adb")
    if not adb:
        log.warning("adb not found; install android-platform-tools")
        return False
    result = subprocess.run([adb, *args], capture_output=True, text=True, timeout=10)
    if result.returncode != 0:
        log.warning("adb %s failed: %s", args[0], result.stderr.strip())
        return False
    return True


def connect_phone(port: int, token: str) -> bool:
    """Forward the phone's localhost:port to the Mac and open the dashboard."""
    if not _adb("reverse", f"tcp:{port}", f"tcp:{port}"):
        return False
    url = f"http://localhost:{port}/#token={token}"
    return _adb(
        "shell", "am", "start", "-a", "android.intent.action.VIEW",
        "-d", url, "com.android.chrome",
    )
