"""The explicit list of widgets: what collects data and which actions the phone may call."""

from . import helper, now_playing, timers, weather

COLLECTORS = [timers.run, weather.run, helper.run, now_playing.run]

ACTIONS = {**timers.ACTIONS, **helper.ACTIONS, **now_playing.ACTIONS}
