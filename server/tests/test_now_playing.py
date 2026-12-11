import pytest
from sidekick.widgets import now_playing as np

FULL = {
    "type": "data",
    "diff": False,
    "payload": {
        "title": "Tose Naina",
        "artist": "Arijit Singh",
        "album": "Mickey Virus",
        "playing": True,
        "durationMicros": 263549206,
        "elapsedTimeMicros": 91426125,
        "timestampEpochMicros": 1796000000000000,
        "artworkData": "QUJD",
        "artworkMimeType": "image/jpeg",
        "bundleIdentifier": "com.brave.Browser.app.x",
    },
}


def test_full_then_diff_merge():
    raw = np.merge({}, FULL)
    raw = np.merge(raw, {"type": "data", "diff": True, "payload": {"playing": False, "album": None}})
    assert raw["playing"] is False and "album" not in raw and raw["title"] == "Tose Naina"


def test_non_diff_replaces_state():
    raw = np.merge(np.merge({}, FULL), {"type": "data", "diff": False, "payload": {}})
    assert raw == {}


def test_summarize():
    s = np.summarize(np.merge({}, FULL))
    assert s == {
        "title": "Tose Naina",
        "artist": "Arijit Singh",
        "album": "Mickey Virus",
        "playing": True,
        "duration": 263.549206,
        "elapsed": 91.426125,
        "timestamp": 1796000000.0,
        "artwork": "data:image/jpeg;base64,QUJD",
    }


def test_summarize_nothing_playing():
    assert np.summarize({}) is None


def test_only_fixed_commands_are_exposed():
    assert set(np.ACTIONS) == {"media.toggle", "media.next", "media.prev", "media.seek"}


class SeekHub:
    def __init__(self, track):
        self.latest = {"now_playing": {"data": track}} if track is not None else {}


@pytest.mark.parametrize(
    "position,expected",
    [
        (61.5, 61_500_000),
        (0, 0),
        (500, 204_000_000),       # clamped to the track length
        (-1, None),
        (float("nan"), None),
        (float("inf"), None),
        ("61", None),
        (True, None),
        (None, None),
    ],
)
def test_seek_validates(position, expected):
    hub = SeekHub({"title": "A", "duration": 204.0})
    assert np.seek_micros(hub, {"position": position}) == expected


def test_seek_needs_a_track():
    assert np.seek_micros(SeekHub(None), {"position": 10}) is None
