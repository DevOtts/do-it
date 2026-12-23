# NEVER set: the harness lists this file in gates.reuse.always_run, so it runs fresh in every gated run.
def test_guard():
    assert True
