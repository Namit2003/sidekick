import asyncio

import pytest

from sidekick.widgets import timers


class FakeHub:
    def __init__(self):
        self.published = []

    async def publish(self, topic, data):
        self.published.append((topic, [dict(t) for t in data]))

    @property
    def last(self):
        return self.published[-1][1]


@pytest.fixture(autouse=True)
def reset():
    timers._timers.clear()


def run(coro):
    asyncio.run(coro)


def test_start_pause_resume_cancel():
    hub = FakeHub()
    run(timers.start(hub, {"minutes": 25, "label": "Focus"}))
    (t,) = hub.last
    assert t["label"] == "Focus" and t["duration"] == 1500 and t["ends_at"] is not None

    run(timers.pause(hub, {"id": t["id"]}))
    assert hub.last[0]["ends_at"] is None
    assert 1499 <= hub.last[0]["remaining"] <= 1500

    run(timers.resume(hub, {"id": t["id"]}))
    assert hub.last[0]["ends_at"] is not None and hub.last[0]["remaining"] is None

    run(timers.cancel(hub, {"id": t["id"]}))
    assert hub.last == []


@pytest.mark.parametrize(
    "args",
    [{}, {"minutes": 0}, {"minutes": 181}, {"minutes": "5"}, {"minutes": 2.5}, {"minutes": True}, {"minutes": 5, "label": 3}],
)
def test_invalid_start_is_ignored(args):
    hub = FakeHub()
    run(timers.start(hub, args))
    assert hub.published == []


def test_label_trimmed_and_count_capped():
    hub = FakeHub()
    for _ in range(7):
        run(timers.start(hub, {"minutes": 1, "label": "x" * 50}))
    assert len(hub.last) == timers.MAX_TIMERS
    assert len(hub.last[0]["label"]) == timers.MAX_LABEL


def test_unknown_id_is_ignored():
    hub = FakeHub()
    run(timers.cancel(hub, {"id": 999}))
    run(timers.pause(hub, {"id": "1"}))
    assert hub.published == []
