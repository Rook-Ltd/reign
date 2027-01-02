"""``reign config set`` hands the Desktop agent the line that draws the setting's switch in its reply."""

from agent.delegation_context import delegated_child_context
from gateway.session_surface import surface_turn_scope
from reign_cli.config_key_notices import chat_setting_notice
from terminal_backends.local import _inject_session_context_env


def test_the_switch_is_offered_only_where_the_app_draws_it_and_for_the_chats_own_agent(monkeypatch):
    def notice(surface, key="timezone", agent="default"):
        env = {"REIGN_SESSION_REPLY_SURFACE": "desktop"}  # a nested Reign inherits its launcher's answer
        with surface_turn_scope({"surface": surface}):
            _inject_session_context_env(env)
        monkeypatch.setenv("REIGN_SESSION_REPLY_SURFACE", env.get("REIGN_SESSION_REPLY_SURFACE", ""))
        monkeypatch.setenv("REIGN_SESSION_PROFILE", agent)
        return chat_setting_notice(key)

    monkeypatch.setattr("reign_cli.profiles.get_active_profile_name", lambda: "default")
    assert '::setting{key="timezone"}' in notice("desktop")
    assert '::setting{key="terminal.timeout"}' in notice("desktop", "terminal")
    assert [notice("cli"), notice("tui"), notice(None)] == ["", "", ""]
    with delegated_child_context():
        assert notice("desktop") == ""  # a subagent answers its parent, not the app
    assert notice("desktop", agent="writer") == ""  # ``reign -p other config set``: another agent's value
    assert [notice("desktop", key) for key in ("approvals.mode", "approvals", "tts.provider")] == ["", "", ""]
