from src.pkg import b


def test_from_import_names_a_module():
    assert b.b_value() == 2
