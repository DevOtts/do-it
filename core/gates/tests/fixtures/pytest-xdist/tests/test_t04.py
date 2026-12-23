import pkg.a


def test_bare_import_resolved_under_src():
    assert pkg.a.a_value() == 5
