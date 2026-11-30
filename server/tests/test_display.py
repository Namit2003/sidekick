from sidekick.widgets import display


def test_defaults_and_validation():
    assert display.settings({}) == display.DEFAULTS
    cfg = {"display": {"dim_from": "22:30", "dim_to": "25:00", "dim_level": 0.5}}
    assert display.settings(cfg) == {"dim_from": "22:30", "dim_to": "07:00", "dim_level": 0.5}
    assert display.settings({"display": {"dim_level": 0}})["dim_level"] == 0.3
    assert display.settings({"display": {"dim_level": True}})["dim_level"] == 0.3
