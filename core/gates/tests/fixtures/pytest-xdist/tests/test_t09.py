from unittest import mock


def test_patch_target_is_a_dependency():
    with mock.patch("src.pkg.c.helper") as m:
        m.return_value = 9
        import src.pkg.c as c

        assert c.helper() == 9
