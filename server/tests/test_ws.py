import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from sidekick.main import create_app

TOKEN = "test-token"
GOOD_ORIGIN = {"origin": "http://localhost:8765"}


@pytest.fixture
def client(tmp_path):
    return TestClient(create_app(TOKEN, web_dist=tmp_path / "missing"))


def test_valid_token_gets_hello(client):
    with client.websocket_connect("/ws", headers=GOOD_ORIGIN) as ws:
        ws.send_json({"type": "auth", "token": TOKEN})
        msg = ws.receive_json()
    assert msg["topic"] == "hello"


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
