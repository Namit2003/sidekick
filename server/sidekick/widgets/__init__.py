"""The explicit list of widgets: what collects data and which actions the phone may call."""

from . import timers, weather

COLLECTORS = [timers.run, weather.run]

ACTIONS = {**timers.ACTIONS}
