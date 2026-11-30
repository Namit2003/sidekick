"""The explicit list of widgets: what collects data and which actions the phone may call."""

from . import helper, timers, weather

COLLECTORS = [timers.run, weather.run, helper.run]

ACTIONS = {**timers.ACTIONS, **helper.ACTIONS}
