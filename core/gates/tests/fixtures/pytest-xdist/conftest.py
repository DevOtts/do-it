# CORE file of the fixture (every key changes when it changes). pytest.ini's `pythonpath` puts src/ on the import path
# so a bare `import pkg.a` resolves (A31: a conftest that writes the import path itself widens the whole leg).
import os
import time


def pytest_runtest_setup(item):
    # test switch: slow every test so a harness can kill the run between finish rows
    ms = os.environ.get("FIXTURE_SLOW_MS")
    if ms:
        time.sleep(int(ms) / 1000.0)
