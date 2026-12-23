import importlib


def test_dynamic_import_makes_the_file_wide():
    mod = importlib.import_module("src.pkg.d")
    assert mod.d_value() == 4
