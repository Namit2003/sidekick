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
    assert set(np.ACTIONS) == {"media.toggle", "media.next", "media.prev"}
