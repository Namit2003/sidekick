import asyncio

from sidekick.widgets import deck


def test_allowlists_filter_bad_entries():
    cfg = {"deck": {
        "apps": ["com.apple.Notes", "-rf", "a b", "../x", 5, "com.brave.Browser.app.abc"],
        "shortcuts": ["Lights", "", "-i x", 3, "x" * 101],
    }}
    assert deck.allowed_apps(cfg) == ["com.apple.Notes", "com.brave.Browser.app.abc"]
    assert deck.allowed_shortcuts(cfg) == ["Lights"]
    assert deck.allowed_apps({"deck": "nope"}) == [] and deck.allowed_shortcuts({}) == []


def test_run_shortcut_only_allowlisted(monkeypatch):
    calls = []

    async def fake_exec(*argv, **kw):
        calls.append(argv)

        class P:
            async def wait(self):
                return 0
        return P()

    monkeypatch.setattr(deck, "allowed_shortcuts", lambda: ["Lights"])
    monkeypatch.setattr(asyncio, "create_subprocess_exec", fake_exec)

    async def go():
        for name in ["Lights", "Other", ["Lights"], None]:
            await deck.run_shortcut(None, {"name": name})
        await asyncio.gather(*deck._tasks)

    asyncio.run(go())
    assert calls == [("/usr/bin/shortcuts", "run", "Lights")]
    assert not deck._running
