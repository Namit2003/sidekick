import json
import os

import pytest
from fastapi.testclient import TestClient

from sidekick.hub import Hub
from sidekick.main import create_app
from sidekick.widgets import agents

HOOK_TOKEN = "hook-secret"
HEADERS = {"X-Sidekick-Token": HOOK_TOKEN}


@pytest.fixture(autouse=True)
def reset(monkeypatch, tmp_path):
    agents._alerts.clear()
    agents._projects.clear()
    monkeypatch.setattr(agents, "_claude_quota", None)
    monkeypatch.setattr(agents, "QUOTA_CACHE", tmp_path / "quota.json")


@pytest.fixture
def client(tmp_path):
    return TestClient(create_app("t", Hub([], {}), HOOK_TOKEN, web_dist=tmp_path / "missing"))


# ---------- endpoint security ----------

def test_hook_needs_token(client):
    body = {"session_id": "s", "hook_event_name": "Stop"}
    assert client.post("/hooks/claude/event", json=body).status_code == 403
    assert client.post("/hooks/claude/event", json=body, headers={"X-Sidekick-Token": "x"}).status_code == 403
    assert client.post("/hooks/claude/event", json=body, headers=HEADERS).status_code == 204


def test_hook_rejects_browser_requests(client):
    headers = {**HEADERS, "Origin": "http://localhost:8765"}
    assert client.post("/hooks/claude/event", json={}, headers=headers).status_code == 403


def test_hook_rejects_unknown_agent_kind_and_bad_body(client):
    assert client.post("/hooks/opencode/event", json={}, headers=HEADERS).status_code == 404
    assert client.post("/hooks/claude/shell", json={}, headers=HEADERS).status_code == 404
    assert client.post("/hooks/claude/event", content=b"not json", headers=HEADERS).status_code == 400
    assert client.post("/hooks/claude/event", json=[1], headers=HEADERS).status_code == 404
    big = b'{"x":"' + b"a" * 300_000 + b'"}'
    assert client.post("/hooks/claude/event", content=big, headers=HEADERS).status_code == 413


# ---------- alerts ----------

def test_alert_lifecycle():
    agents.ingest("claude", "event", {
        "session_id": "s1", "cwd": "/Users/me/proj", "hook_event_name": "Notification",
        "notification_type": "permission_prompt", "message": "Claude needs your permission to use Bash",
    })
    assert agents._alerts[("claude", "s1")]["kind"] == "permission"
    agents.ingest("claude", "event", {"session_id": "s1", "hook_event_name": "UserPromptSubmit", "prompt": "secret"})
    assert ("claude", "s1") not in agents._alerts
    agents.ingest("codex", "event", {"session_id": "c1", "hook_event_name": "PermissionRequest", "tool_name": "shell"})
    assert agents._alerts[("codex", "c1")]["message"] == "Needs approval to use shell"
    agents.ingest("codex", "event", {"session_id": "c1", "hook_event_name": "Stop"})
    assert agents._alerts[("codex", "c1")]["kind"] == "done"


def test_prompt_text_is_never_kept():
    agents.ingest("claude", "event", {"session_id": "s", "hook_event_name": "UserPromptSubmit", "prompt": "secret plan"})
    assert "secret plan" not in json.dumps([agents._alerts, agents._projects])


def test_unknown_alert_session_still_listed():
    agents.ingest("codex", "event", {"session_id": "new", "cwd": "/x/app", "hook_event_name": "Stop"})
    (s,) = agents._with_alerts("codex", [])
    assert s["project"] == "app" and s["alert"]["kind"] == "done"


# ---------- quotas ----------

def test_claude_quota_from_statusline():
    agents.ingest("claude", "statusline", {"rate_limits": {
        "five_hour": {"used_percentage": 34.4, "resets_at": 1796030000},
        "seven_day": {"used_percentage": 12, "resets_at": 1796400000},
    }, "workspace": {"current_dir": "/secret"}})
    q = agents._claude_quota
    assert q["five_hour"] == {"used": 34, "resets_at": 1796030000}
    assert q["week"]["used"] == 12
    assert json.loads(agents.QUOTA_CACHE.read_text())["week"]["used"] == 12


def test_codex_quota():
    q = agents.parse_codex_quota({
        "primary": {"used_percent": 8.0, "window_minutes": 300, "resets_at": 1},
        "secondary": {"used_percent": 1.0, "window_minutes": 10080, "resets_at": 2},
        "credits": {"balance": "2304.39"}, "plan_type": "plus",
    })
    assert q == {"five_hour": {"used": 8, "resets_at": 1}, "week": {"used": 1, "resets_at": 2},
                 "credits": 2304, "plan": "plus"}


# ---------- sessions ----------

def test_claude_sessions_only_live_pids(tmp_path):
    (tmp_path / "a.json").write_text(json.dumps({
        "pid": os.getpid(), "sessionId": "live", "cwd": "/Users/me/sidekick",
        "name": "sidekick-1", "status": "busy", "statusUpdatedAt": 1000,
    }))
    (tmp_path / "b.json").write_text(json.dumps({"pid": 999999, "sessionId": "dead", "status": "idle"}))
    (tmp_path / "c.json").write_text("not json")
    (s,) = agents.claude_sessions(tmp_path)
    assert (s["id"], s["project"], s["status"]) == ("live", "sidekick", "working")


def test_parse_rollout(tmp_path):
    f = tmp_path / "rollout-1.jsonl"
    lines = [
        {"type": "session_meta", "payload": {"id": "abc", "cwd": "/Users/me/app", "base_instructions": "x"}},
        {"type": "event_msg", "payload": {"type": "task_started"}},
        {"type": "event_msg", "payload": {"type": "token_count", "rate_limits": {"primary": {"used_percent": 5}}}},
        {"type": "response_item", "payload": {"type": "message", "content": "private"}},
    ]
    f.write_text("\n".join(json.dumps(x) for x in lines) + "\n")
    info = agents.parse_rollout(f)
    assert info["id"] == "abc" and info["project"] == "app" and info["working"] is True
    assert info["rate_limits"] == {"primary": {"used_percent": 5}}

    with f.open("a") as fh:
        fh.write(json.dumps({"type": "event_msg", "payload": {"type": "task_complete"}}) + "\n")
    assert agents.parse_rollout(f)["working"] is False
