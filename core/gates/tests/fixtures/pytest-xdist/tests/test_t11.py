import os


def test_fails_on_its_first_attempt():
    state = os.environ.get("FIXTURE_STATE_DIR")
    if state and os.environ.get("FIXTURE_PLANTED") == "1":
        marker = os.path.join(state, "t11.attempt")
        if not os.path.exists(marker):
            with open(marker, "w") as fh:
                fh.write("1")
            assert False, "first attempt fails"
