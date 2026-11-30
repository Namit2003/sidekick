import asyncio

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from sidekick.hub import Hub
from sidekick.main import create_app

TOKEN = "test-token"
GOOD_ORIGIN = {"origin": "http://localhost:8765"}


def make_client(tmp_path, collectors=(), actions=None):
    hub = Hub(list(collectors), actions or {})
    return TestClient(create_app(TOKEN, hub, "hook-secret", web_dist=tmp_path / "missing")), hub


@pytest.fixture
def client(tmp_path):
    return make_client(tmp_path)[0]


def authed(client):
    ws = client.websocket_connect("/ws", headers=GOOD_ORIGIN)
    conn = ws.__enter__()
    conn.send_json({"type": "auth", "token": TOKEN})
    assert conn.receive_json()["topic"] == "hello"
    return ws, conn


def test_valid_token_gets_hello(client):
    ws, _ = authed(client)
    ws.__exit__(None, None, None)


def test_wrong_token_is_closed(client):
    with client.websocket_connect("/ws", headers=GOOD_ORIGIN) as ws:
        ws.send_json({"type": "auth", "token": "nope"})
        with pytest.raises(WebSocketDisconnect) as e:
            ws.receive_json()
    assert e.value.code == 1008


def test_non_json_first_message_is_closed(client):
    with client.websocket_connect("/ws", headers=GOOD_ORIGIN) as ws:
        ws.send_text("hi")
        with pytest.raises(WebSocketDisconnect):
            ws.receive_json()


@pytest.mark.parametrize("origin", [None, "http://evil.example", "http://localhost:5173"])
def test_bad_origin_is_rejected(client, origin):
    headers = {"origin": origin} if origin else {}
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/ws", headers=headers):
            pass


def test_collector_runs_while_connected_and_publishes(tmp_path):
    state = {"cancelled": False}

    async def ticker(hub):
        try:
            await hub.publish("tick", 1)
            await asyncio.Event().wait()
        except asyncio.CancelledError:
            state["cancelled"] = True
            raise

    client, hub = make_client(tmp_path, collectors=[ticker])
    with client:
        ws, conn = authed(client)
        msg = conn.receive_json()
        assert (msg["topic"], msg["data"]) == ("tick", 1)
        ws.__exit__(None, None, None)
        client.portal.call(asyncio.sleep, 0.05)
    assert state["cancelled"]
    assert hub.latest["tick"]["data"] == 1


def test_only_allowlisted_actions_run(tmp_path):
    calls = []

    async def ping(hub, args):
        calls.append(args)

    client, _ = make_client(tmp_path, actions={"ping": ping})
    with client:
        ws, conn = authed(client)
        conn.send_json({"type": "action", "id": "ping", "args": {"n": 1}})
        conn.send_json({"type": "action", "id": "rm -rf /", "args": {}})
        conn.send_json({"type": "action", "id": "ping", "args": "not a dict"})
        client.portal.call(asyncio.sleep, 0.05)
        ws.__exit__(None, None, None)
    assert calls == [{"n": 1}, {}]


def test_publish_skips_unchanged_data():
    sent = []

    class WS:
        async def send_json(self, msg):
            sent.append(msg["data"])

    hub = Hub([], {})
    hub.clients.add(WS())

    async def go():
        for value in (1, 1, 1, 2, 2, 1):
            await hub.publish("t", value)

    asyncio.run(go())
    assert sent == [1, 2, 1]


def test_current_build(tmp_path):
    from sidekick.main import current_build
    assert current_build(tmp_path) == ""
    (tmp_path / "index.html").write_text('<script type="module" crossorigin src="/assets/index-abc.js"></script>')
    assert current_build(tmp_path) == "/assets/index-abc.js"
