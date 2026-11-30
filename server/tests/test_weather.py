from urllib.parse import parse_qs, urlparse

from sidekick.widgets import weather

SAMPLE = {
    "current": {"temperature_2m": 21.6, "weather_code": 2, "is_day": 0},
    "daily": {"temperature_2m_max": [28.4], "temperature_2m_min": [17.2]},
}


def test_parse():
    assert weather.parse(SAMPLE) == {
        "temp": 22,
        "high": 28,
        "low": 17,
        "temp_f": 71,
        "high_f": 83,
        "low_f": 63,
        "condition": "Partly cloudy",
        "code": 2,
        "is_day": False,
    }


def test_url_rounds_location():
    q = parse_qs(urlparse(weather.build_url({"latitude": 19.07283, "longitude": 72.88261})).query)
    assert q["latitude"] == ["19.1"] and q["longitude"] == ["72.9"]
    assert "temperature_unit" not in q


def test_url_needs_numeric_location():
    assert weather.build_url({}) is None
    assert weather.build_url({"latitude": "19", "longitude": 72}) is None
    assert weather.build_url({"latitude": True, "longitude": 72}) is None
