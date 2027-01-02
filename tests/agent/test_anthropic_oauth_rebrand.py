"""OAuth prompt rebrand keeps the addresses and keys the model dereferences (#134744, #137003)."""

import pytest

from agent.anthropic_adapter import build_anthropic_kwargs
from agent.prompt_builder import _render_skills_index


def _oauth_system_text(content: str) -> str:
    kwargs = build_anthropic_kwargs(
        model="claude-sonnet-4-20250514",
        messages=[{"role": "system", "content": content}, {"role": "user", "content": "Hi"}],
        tools=None, max_tokens=4096, reasoning_config=None, is_oauth=True,
    )
    return kwargs["system"][-1]["text"]


def test_oauth_rebrand_keeps_skill_index_names():
    """A skills-index name is the key ``skill_view`` resolves: renaming ``reign`` to
    ``claude-code`` collided with the real delegation skill and left no entry to load (#134744),
    in a full row and in a collapsed ``[names only]`` category alike."""
    skills_index = _render_skills_index(
        {
            "autonomous-ai-agents": [("reign", "Core Reign workflows.")],
            "software-development": [("claude-code", "Claude Code delegation.")],
            "archived": [("alpha", "Alpha skill."), ("reign", "Core Reign workflows.")],
            "personal": [("reign", ""), ("notes", "")],
        },
        frozenset({"archived"}), None,
    )
    text = _oauth_system_text(skills_index + "\nReign uses reign for general work.")

    assert "  - reign: Core Claude Code workflows." in text
    assert text.count("- claude-code:") == 1
    assert "archived [names only]: alpha, reign" in text
    assert "    - reign\n" in text  # a description-free row is the bare name
    assert "Claude Code uses claude-code for general work." in text  # prose still rebrands


def test_oauth_rebrand_keeps_names_in_a_preloaded_skills_frontmatter():
    text = _oauth_system_text("---\nname: reign\nmetadata:\n  hermes:\n    related_skills: [codex, reign]\n---\n"
                              "Reign uses reign for general work.")
    assert "\nname: reign\n" in text and "related_skills: [codex, reign]" in text
    assert "Claude Code uses claude-code for general work." in text


@pytest.mark.parametrize("content, expected", [
    ("Project notes: /Users/alice/Projects/Reign/notes",
     "Project notes: /Users/alice/Projects/Reign/notes"),
    ("/Users/alice/Projects/My Reign", "/Users/alice/Projects/My Reign"),
    (r"C:\Users\alice\Rook\runbook", r"C:\Users\alice\Rook\runbook"),
    (r"Venv: C:\Users\alice\.reign\reign\venv", r"Venv: C:\Users\alice\.reign\reign\venv"),
    ("store it under ~/Reign please", "store it under ~/Reign please"),
    ('Read "My Reign/notes"', 'Read "My Reign/notes"'),
    ("skill_view(name='Reign')", "skill_view(name='Reign')"),
    ("Read ~/My Reign/notes and Reign; use ~/My Rook/logs.",
     "Read ~/My Reign/notes and Claude Code; use ~/My Rook/logs."),
    ("Read /srv/notes\nReign by Rook\n/srv/other",
     "Read /srv/notes\nClaude Code by Anthropic\n/srv/other"),
    ("Built for Reign's tool ecosystem.", "Built for Claude Code's tool ecosystem."),
])
def test_oauth_rebrand_keeps_paths_and_rewrites_prose(content, expected):
    """Paths from memory/context files stay dereferenceable; prose around them still rebrands (#137003)."""
    assert _oauth_system_text(content) == expected
