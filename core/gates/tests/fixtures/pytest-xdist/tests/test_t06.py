import time

import pytest

from src.pkg import d


@pytest.mark.parametrize("n", range(6))
def test_sleeps(n):
    time.sleep(0.3)
    assert d.d_value() == 4
