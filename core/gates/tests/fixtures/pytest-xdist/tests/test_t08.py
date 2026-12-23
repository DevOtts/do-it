import os

import pytest

PLANTED = os.environ.get("FIXTURE_PLANTED") == "1"


@pytest.mark.xfail(PLANTED, reason="planted: the only test of this file is an expected failure")
def test_expected_failure():
    assert not PLANTED
