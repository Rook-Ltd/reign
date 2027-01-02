"""Contracts for native Reign Mail status and human control actions."""

from __future__ import annotations

from typing import Any

from pydantic import Field

from .base import JsonValue, Result
from .common import ProfileParams
from .registry import method


class ReignMailStatusParams(ProfileParams):
    """Fetch the current Reign Mail workspace view for the signed-in user."""


class ReignMailControlParams(ProfileParams):
    """Dispatch a typed Reign Mail control action on behalf of the signed-in user."""

    action: dict[str, JsonValue] = Field(description="ReignMailAction payload (must include 'kind').")


class ReignMailControlResult(Result):
    """Response from ``reign_mail.status`` or ``reign_mail.control``."""

    available: bool
    view: dict[str, Any] | None = None
    links: dict[str, Any] | None = None
    expires_at: str | None = None
    sync_state: dict[str, Any] | None = None
    error_code: str | None = None
    error_message: str | None = None


method(
    "reign_mail.status",
    params=ReignMailStatusParams,
    result=ReignMailControlResult,
    doc="Read the signed-in user's Reign Mail status, inboxes, approvals, held mail, and claimability.",
)

method(
    "reign_mail.control",
    params=ReignMailControlParams,
    result=ReignMailControlResult,
    doc="Run a human-initiated Reign Mail action (claim, settings, approve/discard, release/block, compose, calendar, trust codes).",
)
