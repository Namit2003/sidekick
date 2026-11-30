import stat

from sidekick import auth


def test_token_created_once_with_private_mode(tmp_path):
    path = tmp_path / "cfg" / "token"
    first = auth.load_or_create_token(path)
    assert len(first) >= 40
    assert stat.S_IMODE(path.stat().st_mode) == 0o600
    assert auth.load_or_create_token(path) == first


def test_token_ok():
    assert auth.token_ok("abc", "abc")
    assert not auth.token_ok("abd", "abc")
    assert not auth.token_ok(None, "abc")
    assert not auth.token_ok(123, "abc")
