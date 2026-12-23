import os


def test_worker_crash():
    os._exit(1)
