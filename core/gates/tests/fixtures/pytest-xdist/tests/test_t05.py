import os

import pytest

PLANTED = os.environ.get("FIXTURE_PLANTED") == "1"


@pytest.mark.skipif(PLANTED, reason="planted: every test of this file skips")
def test_first():
    assert True


@pytest.mark.skipif(PLANTED, reason="planted: every test of this file skips")
def test_second():
    assert True
