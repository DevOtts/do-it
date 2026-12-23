import os

import pytest

if os.environ.get("FIXTURE_PLANTED") == "1":
    pytestmark = pytest.mark.integration


def test_needs_a_live_service():
    assert True
