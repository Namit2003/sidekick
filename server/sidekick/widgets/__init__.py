"""The explicit list of widgets: what collects data and which actions the phone may call."""

from . import agents, deck, display, helper, now_playing, system, timers, weather

COLLECTORS = [timers.run, weather.run, helper.run, now_playing.run, system.run, agents.run, deck.run, display.run]

ACTIONS = {**timers.ACTIONS, **helper.ACTIONS, **now_playing.ACTIONS, **deck.ACTIONS}
