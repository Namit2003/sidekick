"""The explicit list of widgets: what collects data and which actions the phone may call."""

from . import timers

COLLECTORS = [timers.run]

ACTIONS = {**timers.ACTIONS}
