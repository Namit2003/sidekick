"""Claude Code and Codex: sessions, quotas and attention alerts.

- Sessions: Claude's ~/.claude/sessions/*.json and Codex's rollout logs (read-only).
- Quota: Claude's status line input (sent by our hook script) and Codex's rollout logs.
- Alerts: notify-only hooks POST to /hooks/{agent}/event.

Only names, project folders, statuses and short notification messages are kept.
Prompts, tool inputs and transcripts are never stored or sent to the phone.
"""

import asyncio
import json
import logging
import os
import time
from pathlib import Path
from typing import Any

from ..auth import CONFIG_DIR
from ..hub import Hub

TOPIC = "agents"
POLL_S = 3
CLAUDE_SESSIONS = Path.home() / ".claude" / "sessions"
CODEX_SESSIONS = Path.home() / ".codex" / "sessions"
QUOTA_CACHE = CONFIG_DIR / "claude-quota.json"
CODEX_ACTIVE_S = 30 * 60  # rollout touched within this window = listed session
CODEX_QUOTA_LOOKBACK_S = 7 * 86400
TAIL_BYTES = 512 * 1024
DONE_ALERT_TTL_S = 10 * 60
MAX_MESSAGE = 120
AGENTS = {"claude", "codex"}
log = logging.getLogger(__name__)

# (agent, session_id) -> {"kind": "permission" | "input" | "done", "message": str, "ts": float}
_alerts: dict[tuple[str, str], dict[str, Any]] = {}
# session_id -> project folder name, learned from hook events
_projects: dict[tuple[str, str], str] = {}
_claude_quota: dict[str, Any] | None = None
_wake = asyncio.Event()


# ---------- hooks ----------

def ingest(agent: str, kind: str, body: dict[str, Any]) -> bool:
    """Handle one hook/status-line POST. Returns False for unknown agent/kind."""
    if agent not in AGENTS:
        return False
    if kind == "statusline" and agent == "claude":
        quota = _parse_claude_quota(body.get("rate_limits"))
        if quota:
            _set_claude_quota(quota)
    elif kind == "event":
        _ingest_event(agent, body)
    else:
        return False
    _wake.set()
    return True


def _ingest_event(agent: str, body: dict[str, Any]) -> None:
    sid, event = body.get("session_id"), body.get("hook_event_name")
    if not isinstance(sid, str) or not isinstance(event, str):
        return
    key = (agent, sid)
    if isinstance(body.get("cwd"), str):
        _projects[key] = os.path.basename(body["cwd"].rstrip("/"))

    if event == "Notification":
        message = body.get("message") if isinstance(body.get("message"), str) else ""
        ntype = body.get("notification_type")
        is_permission = ntype == "permission_prompt" or "permission" in message.lower()
        _alerts[key] = _alert("permission" if is_permission else "input", message)
    elif event == "PermissionRequest":
        tool = body.get("tool_name") if isinstance(body.get("tool_name"), str) else "a tool"
        _alerts[key] = _alert("permission", f"Needs approval to use {tool}")
    elif event == "Stop":
        _alerts[key] = _alert("done", "Finished")
    elif event in ("UserPromptSubmit", "SessionStart", "PostToolUse"):
        _alerts.pop(key, None)  # you're engaged again
    elif event == "SessionEnd":
        _alerts.pop(key, None)
        _projects.pop(key, None)


def _alert(kind: str, message: str) -> dict[str, Any]:
    return {"kind": kind, "message": message[:MAX_MESSAGE], "ts": time.time()}


# ---------- quotas ----------

def _parse_claude_quota(rl: Any) -> dict[str, Any] | None:
    if not isinstance(rl, dict):
        return None
    out = {}
    for src, dst in (("five_hour", "five_hour"), ("seven_day", "week")):
        w = rl.get(src)
        if isinstance(w, dict) and isinstance(w.get("used_percentage"), (int, float)):
            out[dst] = {"used": round(w["used_percentage"]), "resets_at": w.get("resets_at")}
    return out or None


def _set_claude_quota(quota: dict[str, Any]) -> None:
    global _claude_quota
    quota = {**quota, "updated": time.time()}
    if _claude_quota and {k: v for k, v in _claude_quota.items() if k != "updated"} == {
        k: v for k, v in quota.items() if k != "updated"
    }:
        return
    _claude_quota = quota
    try:
        QUOTA_CACHE.write_text(json.dumps(quota))
        os.chmod(QUOTA_CACHE, 0o600)
    except OSError:
        pass


def _load_claude_quota() -> dict[str, Any] | None:
    try:
        data = json.loads(QUOTA_CACHE.read_text())
        return data if isinstance(data, dict) else None
    except (OSError, ValueError):
        return None


def parse_codex_quota(rl: Any) -> dict[str, Any] | None:
    if not isinstance(rl, dict):
        return None
    out: dict[str, Any] = {}
    for src, dst in (("primary", "five_hour"), ("secondary", "week")):
        w = rl.get(src)
        if isinstance(w, dict) and isinstance(w.get("used_percent"), (int, float)):
            out[dst] = {"used": round(w["used_percent"]), "resets_at": w.get("resets_at")}
    credits = rl.get("credits")
    if isinstance(credits, dict) and credits.get("balance") is not None:
        try:
            out["credits"] = round(float(credits["balance"]))
        except (TypeError, ValueError):
            pass
    if isinstance(rl.get("plan_type"), str):
        out["plan"] = rl["plan_type"]
    return out or None


# ---------- sessions ----------

def _alive(pid: Any) -> bool:
    if not isinstance(pid, int) or pid <= 0:
        return False
    try:
        os.kill(pid, 0)
        return True
    except PermissionError:
        return True
    except OSError:
        return False


def claude_sessions(directory: Path = CLAUDE_SESSIONS) -> list[dict[str, Any]]:
    sessions = []
    for f in directory.glob("*.json"):
        try:
            d = json.loads(f.read_text())
        except (OSError, ValueError):
            continue
        if not isinstance(d, dict) or not _alive(d.get("pid")) or not isinstance(d.get("sessionId"), str):
            continue
        cwd = d.get("cwd") if isinstance(d.get("cwd"), str) else ""
        sessions.append({
            "id": d["sessionId"],
            "name": d.get("name") if isinstance(d.get("name"), str) else "",
            "project": os.path.basename(cwd.rstrip("/")),
            "status": "working" if d.get("status") == "busy" else "idle",
            "since": (d.get("statusUpdatedAt") or d.get("startedAt") or 0) / 1000,
        })
    return sessions


def _tail_lines(path: Path) -> list[bytes]:
    with path.open("rb") as f:
        f.seek(0, os.SEEK_END)
        size = f.tell()
        f.seek(max(0, size - TAIL_BYTES))
        data = f.read()
    lines = data.split(b"\n")
    return lines[1:] if size > TAIL_BYTES else lines  # first line may be partial


def _find(obj: Any, key: str) -> Any:
    if isinstance(obj, dict):
        if key in obj:
            return obj[key]
        for v in obj.values():
            found = _find(v, key)
            if found is not None:
                return found
    return None


def parse_rollout(path: Path) -> dict[str, Any]:
    """Session id, project, busy state and the latest rate limits from one rollout log."""
    info: dict[str, Any] = {"id": None, "project": "", "working": False, "rate_limits": None}
    try:
        with path.open("rb") as f:
            meta = json.loads(f.readline())
        payload = meta.get("payload") or {}
        info["id"] = payload.get("id") or payload.get("session_id")
        if isinstance(payload.get("cwd"), str):
            info["project"] = os.path.basename(payload["cwd"].rstrip("/"))
    except (OSError, ValueError, AttributeError):
        pass
    try:
        lines = _tail_lines(path)
    except OSError:
        return info
    for line in lines:
        if b"task_started" not in line and b"task_complete" not in line and b"rate_limits" not in line:
            continue
        try:
            rec = json.loads(line)
        except ValueError:
            continue
        ptype = (rec.get("payload") or {}).get("type") if isinstance(rec, dict) else None
        if ptype == "task_started":
            info["working"] = True
        elif ptype == "task_complete":
            info["working"] = False
        rl = _find(rec, "rate_limits")
        if isinstance(rl, dict):
            info["rate_limits"] = rl
    return info


def codex_state(directory: Path = CODEX_SESSIONS) -> tuple[list[dict[str, Any]], dict[str, Any] | None]:
    now = time.time()
    files = []
    for f in directory.glob("**/rollout-*.jsonl"):
        try:
            mtime = f.stat().st_mtime
        except OSError:
            continue
        if now - mtime < CODEX_QUOTA_LOOKBACK_S:
            files.append((mtime, f))
    files.sort(reverse=True)

    sessions, quota = [], None
    for mtime, f in files:
        recent = now - mtime < CODEX_ACTIVE_S
        if not recent and quota is not None:
            break
        info = parse_rollout(f)
        if quota is None and info["rate_limits"]:
            quota = parse_codex_quota(info["rate_limits"])
        if recent and info["id"]:
            sessions.append({
                "id": info["id"],
                "name": "",
                "project": info["project"],
                "status": "working" if info["working"] else "idle",
                "since": mtime,
            })
    return sessions, quota


# ---------- publish ----------

def _with_alerts(agent: str, sessions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    now = time.time()
    for key, alert in list(_alerts.items()):
        if alert["kind"] == "done" and now - alert["ts"] > DONE_ALERT_TTL_S:
            del _alerts[key]
    known = {s["id"] for s in sessions}
    out = [{**s, "alert": _alerts.get((agent, s["id"]))} for s in sessions]
    # Alerts for sessions we can't see in files yet (e.g. a brand-new Codex session).
    for (a, sid), alert in _alerts.items():
        if a == agent and sid not in known:
            out.append({"id": sid, "name": "", "project": _projects.get((a, sid), ""),
                        "status": "idle", "since": alert["ts"], "alert": alert})
    return sorted(out, key=lambda s: (s["alert"] is None, -s["since"]))


def snapshot() -> dict[str, Any]:
    codex_sessions, codex_quota = codex_state()
    return {
        "claude": {"quota": _claude_quota, "sessions": _with_alerts("claude", claude_sessions())},
        "codex": {"quota": codex_quota, "sessions": _with_alerts("codex", codex_sessions)},
    }


async def run(hub: Hub) -> None:
    global _claude_quota
    if _claude_quota is None:
        _claude_quota = _load_claude_quota()
    while True:
        await hub.publish(TOPIC, await asyncio.to_thread(snapshot))
        _wake.clear()
        try:
            await asyncio.wait_for(_wake.wait(), POLL_S)
        except TimeoutError:
            pass
