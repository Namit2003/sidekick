import asyncio
import json
import shutil
import tempfile
from pathlib import Path

import pytest

from sidekick.widgets import helper


class FakeWriter:
    def __init__(self):
        self.lines = []

    def write(self, data):
        self.lines.append(json.loads(data))

    async def drain(self):
        pass


@pytest.fixture
def writer(monkeypatch):
    w = FakeWriter()
    monkeypatch.setattr(helper, "_writer", w)
    return w


@pytest.mark.parametrize(
    "args,sent",
    [
        ({"level": 0.5}, [{"cmd": "volume.set", "level": 0.5}]),
        ({"level": 1}, [{"cmd": "volume.set", "level": 1.0}]),
        ({"level": 1.5}, []),
        ({"level": -0.1}, []),
        ({"level": "0.5"}, []),
        ({"level": True}, []),
        ({}, []),
    ],
)
def test_set_volume_validates(writer, args, sent):
    asyncio.run(helper.set_volume(None, args))
    assert writer.lines == sent


def test_set_mute_validates(writer):
    asyncio.run(helper.set_mute(None, {"muted": True}))
    asyncio.run(helper.set_mute(None, {"muted": 1}))
    assert writer.lines == [{"cmd": "volume.mute", "muted": True}]


def test_commands_dropped_when_helper_not_running(monkeypatch):
    monkeypatch.setattr(helper, "_writer", None)
    asyncio.run(helper.set_volume(None, {"level": 0.5}))  # no error


def test_mic_mute_validates(writer):
    asyncio.run(helper.set_mic_mute(None, {"muted": False}))
    asyncio.run(helper.set_mic_mute(None, {"muted": "yes"}))
    assert writer.lines == [{"cmd": "mic.mute", "muted": False}]


def test_open_app_only_allowlisted(writer, monkeypatch):
    monkeypatch.setattr(helper.deck, "allowed_apps", lambda: ["com.apple.Notes"])
    for app in ["com.apple.Notes", "com.apple.Terminal", ["com.apple.Notes"], None]:
        asyncio.run(helper.open_app(None, {"id": app}))
    assert writer.lines == [{"cmd": "app.open", "id": "com.apple.Notes"}]


def test_lock_screen(writer):
    asyncio.run(helper.lock_screen(None, {"anything": 1}))
    assert writer.lines == [{"cmd": "screen.lock"}]


class FakeHub:
    def __init__(self):
        self.published = []
        self.latest = {}

    async def publish(self, topic, data):
        self.published.append((topic, data))


def test_audio_capture_follows_play_state(writer, monkeypatch):
    monkeypatch.setattr(helper, "_audio_wanted", False)
    hub = FakeHub()
    for on in [True, True, False, False]:
        asyncio.run(helper.set_audio(hub, on))
    assert writer.lines == [{"cmd": "audio.start"}, {"cmd": "audio.stop"}]
    assert hub.published == [("audio", None)]


def test_audio_is_not_a_phone_action():
    assert not any(action.startswith("audio") for action in helper.ACTIONS)


def test_only_one_helper_connection_is_kept(monkeypatch):
    """A second helper connecting (e.g. one launched for a cancelled run) is closed, not left waiting."""
    tmp_path = Path(tempfile.mkdtemp(prefix="sk", dir="/tmp"))  # Unix socket paths must be short
    monkeypatch.setattr(helper, "APP", tmp_path)  # "built"
    monkeypatch.setattr(helper, "CONFIG_DIR", tmp_path)
    monkeypatch.setattr(helper, "SOCKET", tmp_path / "h.sock")
    monkeypatch.setattr(helper.deck, "allowed_apps", lambda: [])
    monkeypatch.setattr(helper, "_audio_wanted", False)

    async def fake_open(*args, **kwargs):
        class Proc:
            async def wait(self):
                return 0
        return Proc()

    monkeypatch.setattr(helper.asyncio, "create_subprocess_exec", fake_open)

    async def scenario():
        task = asyncio.create_task(helper.run(FakeHub()))
        for _ in range(200):
            if (tmp_path / "h.sock").exists():
                break
            await asyncio.sleep(0.01)
        first = await asyncio.open_unix_connection(str(tmp_path / "h.sock"))
        second = await asyncio.open_unix_connection(str(tmp_path / "h.sock"))
        assert await asyncio.wait_for(second[0].read(), 1) == b""  # closed by the server
        assert json.loads(await first[0].readline())["cmd"] == "apps.info"  # first one is served
        task.cancel()
        first[1].close()

    try:
        asyncio.run(asyncio.wait_for(scenario(), 5))
    finally:
        shutil.rmtree(tmp_path, ignore_errors=True)
