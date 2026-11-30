from sidekick import adb


def test_parse_devices():
    assert adb.parse_devices("") == set()
    assert adb.parse_devices("R1\tdevice\nR2\tunauthorized\nR3\toffline\n") == {"R1"}
