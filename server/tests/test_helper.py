import asyncio
import json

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
