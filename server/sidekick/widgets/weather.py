"""Current weather from Open-Meteo (no account or key).

Only a rounded location (~10 km) is sent. This is Sidekick's only internet call.
"""

import asyncio
import json
import logging
import urllib.parse
import urllib.request
from typing import Any

from .. import config
from ..hub import Hub

TOPIC = "weather"
URL = "https://api.open-meteo.com/v1/forecast"
REFRESH_S = 15 * 60
RETRY_S = 2 * 60
log = logging.getLogger(__name__)

# WMO weather codes -> short label
CONDITIONS = {
    0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Cloudy",
    45: "Fog", 48: "Fog",
    51: "Drizzle", 53: "Drizzle", 55: "Drizzle", 56: "Drizzle", 57: "Drizzle",
    61: "Rain", 63: "Rain", 65: "Heavy rain", 66: "Rain", 67: "Rain",
    71: "Snow", 73: "Snow", 75: "Heavy snow", 77: "Snow",
    80: "Showers", 81: "Showers", 82: "Heavy showers",
    85: "Snow showers", 86: "Snow showers",
    95: "Thunderstorm", 96: "Thunderstorm", 99: "Thunderstorm",
}


def build_url(cfg: dict[str, Any]) -> str | None:
    lat, lon = cfg.get("latitude"), cfg.get("longitude")
    if not all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in (lat, lon)):
        return None
    params = {
        "latitude": round(lat, 1),
        "longitude": round(lon, 1),
        "current": "temperature_2m,weather_code,is_day",
        "daily": "temperature_2m_max,temperature_2m_min",
        "timezone": "auto",
        "forecast_days": 1,
    }
    return f"{URL}?{urllib.parse.urlencode(params)}"


def to_f(celsius: float) -> int:
    return round(celsius * 9 / 5 + 32)


def parse(body: dict[str, Any]) -> dict[str, Any]:
    """Temperatures in °C, plus the same in °F (converted before rounding)."""
    cur, daily = body["current"], body["daily"]
    code = cur["weather_code"]
    temp, high, low = cur["temperature_2m"], daily["temperature_2m_max"][0], daily["temperature_2m_min"][0]
    return {
        "temp": round(temp),
        "high": round(high),
        "low": round(low),
        "temp_f": to_f(temp),
        "high_f": to_f(high),
        "low_f": to_f(low),
        "condition": CONDITIONS.get(code, "—"),
        "code": code,
        "is_day": bool(cur["is_day"]),
    }


def _fetch(url: str) -> dict[str, Any]:
    with urllib.request.urlopen(url, timeout=10) as resp:
        return json.load(resp)


async def run(hub: Hub) -> None:
    url = build_url(config.load().get("weather", {}))
    if url is None:
        log.info("weather off: set weather.latitude/longitude in %s", config.CONFIG_FILE)
        return
    while True:
        try:
            await hub.publish(TOPIC, parse(await asyncio.to_thread(_fetch, url)))
            await asyncio.sleep(REFRESH_S)
        except (OSError, ValueError, KeyError, IndexError, TypeError) as e:
            log.warning("weather fetch failed: %s", e)
            await asyncio.sleep(RETRY_S)
