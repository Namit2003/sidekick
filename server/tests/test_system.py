import json
from pathlib import Path

from sidekick.widgets import system

SAMPLE = json.loads((Path(__file__).parent / "macmon_sample.json").read_text())


def test_summarize_real_sample():
    s = system.summarize(SAMPLE)
    assert 0 <= s["cpu"] <= 100 and 0 <= s["gpu"] <= 100
    assert 0 < s["ram_used"] <= s["ram_total"]
    assert 20 < s["cpu_temp"] < 110
    assert s["power"] > 0
    assert isinstance(s["charging"], bool)


def test_summarize_tolerates_missing_fields():
    s = system.summarize({})
    assert s["cpu"] is None and s["cpu_temp"] is None and s["fan_rpm"] is None
