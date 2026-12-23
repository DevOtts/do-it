def test_function_nested_import():
    import src.pkg.d

    assert src.pkg.d.d_value() == 4
