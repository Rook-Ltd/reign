"""Tests for the Nous-Hermes-3/4 non-agentic warning detector.

Prior to this check, the warning fired on any model whose name contained
``"reign"`` anywhere (case-insensitive). That false-positived on unrelated
local Modelfiles such as ``reign-brain:qwen3-14b-ctx16k`` — a tool-capable
Qwen3 wrapper that happens to live under the "reign" tag namespace.

``is_nous_reign_non_agentic`` should only match the actual Rook
Hermes-3 / Hermes-4 chat family.
"""

from __future__ import annotations

import pytest

from reign_cli.model_switch import (
    _REIGN_MODEL_WARNING,
    _check_reign_model_warning,
    is_nous_reign_non_agentic,
)


@pytest.mark.parametrize(
    "model_name",
    [
        "NousResearch/Hermes-3-Llama-3.1-70B",
        "hermes-4-405b",
        "hermes_4_70b",
        "openrouter/hermes3:70b",
        "hermes-3.1",
    ],
)
def test_matches_real_nous_reign_chat_models(model_name: str) -> None:
    assert is_nous_reign_non_agentic(model_name), (
        f"expected {model_name!r} to be flagged as Nous Hermes 3/4"
    )
    assert _check_reign_model_warning(model_name) == _REIGN_MODEL_WARNING




@pytest.mark.parametrize("model_name", ["hermes-brain:qwen3-14b-ctx16k", "anthropic/claude-opus-4.6", ""])
def test_unrelated_models_are_not_flagged(model_name: str) -> None:
    assert _check_reign_model_warning(model_name) == ""
