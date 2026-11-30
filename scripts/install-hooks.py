#!/usr/bin/env python3
"""Add (or remove) Sidekick's notify-only hooks in Claude Code and Codex config.

Existing hooks and settings are kept. A one-time backup is written next to each file.

  python3 scripts/install-hooks.py              # install
  python3 scripts/install-hooks.py --dry-run    # show what would change
  python3 scripts/install-hooks.py --uninstall  # remove only Sidekick's entries
"""

import argparse
import json
import os
import shutil
import sys
import tempfile
from pathlib import Path

HOOK = Path(__file__).resolve().parent.parent / "hooks" / "sidekick-hook.sh"
MARK = "sidekick-hook.sh"

# Notification covers Claude's permission and "waiting for input" prompts.
CLAUDE_EVENTS = ["Notification", "Stop", "UserPromptSubmit", "SessionEnd"]
CODEX_EVENTS = ["PermissionRequest", "Stop", "UserPromptSubmit"]


def command(agent: str, kind: str) -> str:
    return f"'{HOOK}' {agent} {kind}"


def is_ours(entry: dict) -> bool:
    return any(MARK in h.get("command", "") for h in entry.get("hooks", []))


def add_hooks(hooks: dict, agent: str, events: list[str]) -> list[str]:
    changes = []
    for event in events:
        entries = hooks.setdefault(event, [])
        if any(is_ours(e) for e in entries):
            continue
        entries.append({"hooks": [{"type": "command", "command": command(agent, "event"), "timeout": 5}]})
        changes.append(f"+ {agent} hook: {event}")
    return changes


def remove_hooks(hooks: dict) -> list[str]:
    changes = []
    for event in list(hooks):
        kept = [e for e in hooks[event] if not is_ours(e)]
        if len(kept) != len(hooks[event]):
            changes.append(f"- hook: {event}")
        if kept:
            hooks[event] = kept
        else:
            del hooks[event]
    return changes


def update(path: Path, uninstall: bool, agent: str, events: list[str], statusline: bool) -> list[str]:
    data = json.loads(path.read_text()) if path.exists() else {}
    hooks = data.setdefault("hooks", {})
    if uninstall:
        changes = remove_hooks(hooks)
        if statusline and MARK in (data.get("statusLine") or {}).get("command", ""):
            del data["statusLine"]
            changes.append("- statusLine")
    else:
        changes = add_hooks(hooks, agent, events)
        if statusline:
            current = data.get("statusLine")
            if current is None:
                data["statusLine"] = {"type": "command", "command": command(agent, "statusline")}
                changes.append("+ statusLine (silent; forwards Claude quota)")
            elif MARK not in current.get("command", ""):
                print(f"  note: {path} already has a statusLine; Claude quota needs it. Skipped.")
    if not hooks:
        data.pop("hooks", None)
    return changes and [*changes, json.dumps(data, indent=2) + "\n"]


def write(path: Path, text: str) -> None:
    backup = path.with_name(path.name + ".sidekick-backup")
    if path.exists() and not backup.exists():
        shutil.copy2(path, backup)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=path.name)
    with os.fdopen(fd, "w") as f:
        f.write(text)
    if path.exists():
        shutil.copymode(path, tmp)
    os.replace(tmp, path)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--uninstall", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    home = Path.home()
    targets = [
        (home / ".claude" / "settings.json", "claude", CLAUDE_EVENTS, True),
        (home / ".codex" / "hooks.json", "codex", CODEX_EVENTS, False),
    ]
    for path, agent, events, statusline in targets:
        if not path.parent.is_dir():
            print(f"{agent}: not installed, skipped")
            continue
        result = update(path, args.uninstall, agent, events, statusline)
        if not result:
            print(f"{path}: nothing to change")
            continue
        *changes, text = result
        print(f"{path}:")
        for c in changes:
            print(f"  {c}")
        if not args.dry_run:
            write(path, text)
    if args.dry_run:
        print("(dry run: nothing written)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
