"""The top-level parser's help text must not trip the wrong-profile fallback warning.

``main._apply_profile_override`` builds the parser (``top_level_value_flag_sets``) before it
re-homes the process to the sticky ``active_profile``; a help string that resolved the home through
``get_reign_home()`` printed ``[REIGN_HOME fallback] ... wrong profile`` on every ``reign``
command for users of ``reign profile use`` (#112319, also reported in #112839).
"""

from pathlib import Path

import pytest


@pytest.fixture
def sticky_profile_home(monkeypatch, tmp_path):
    import reign_constants

    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    monkeypatch.delenv("REIGN_HOME", raising=False)
    root = tmp_path / ".reign"
    (root / "profiles" / "coder").mkdir(parents=True)
    (root / "active_profile").write_text("coder\n", encoding="utf-8")
    monkeypatch.setattr(reign_constants, "_profile_fallback_warned", False)
    return root


def test_building_the_parser_before_the_profile_override_stays_silent(sticky_profile_home, capsys):
    from reign_cli._parser import build_top_level_parser

    build_top_level_parser()

    assert "REIGN_HOME fallback" not in capsys.readouterr().err


def test_help_text_names_the_profile_config_once_the_process_is_re_homed(sticky_profile_home, monkeypatch):
    from reign_cli._parser import _cfg_path

    monkeypatch.setenv("REIGN_HOME", str(sticky_profile_home / "profiles" / "coder"))

    assert _cfg_path() == "~/.reign/profiles/coder/config.yaml"


def test_a_percent_in_the_home_still_builds_and_renders_the_parser(tmp_path, monkeypatch):
    """argparse %-formats help text; the home path is user data and must reach the help verbatim."""
    from reign_cli._parser import build_top_level_parser
    from reign_constants import display_reign_home

    home = tmp_path / "100%d #x %(prog)s"
    home.mkdir()
    monkeypatch.setenv("REIGN_HOME", str(home))
    monkeypatch.setenv("COLUMNS", "1000")  # keep the path on one help line

    parser, _subparsers, chat_parser = build_top_level_parser()

    for rendered in (parser.format_help(), chat_parser.format_help()):
        assert f"Ignore {display_reign_home(home)}/config.yaml and fall back" in rendered
