"""JSON-RPC handlers for native Reign Mail UI across TUI and Desktop."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from .method_ctx import HandlerRegistry, bind_module

if TYPE_CHECKING:
    def _ok(rid: Any, result: dict) -> dict: ...
    def _err(rid: Any, code: int, message: str, data: Any = None) -> dict: ...

_registry = HandlerRegistry()
method = _registry.method
_profile_scoped = _registry.profile_scoped


def _run_control(rid, action):
    from tools.reign_mail_native import (
        ReignMailApiError,
        ReignMailAuthError,
        ReignMailTimeoutError,
        ReignMailUnavailableError,
        reign_mail_control,
    )

    try:
        res = reign_mail_control(action, allow_inherited_turn_env=True)
    except ReignMailAuthError as exc:
        return _ok(
            rid,
            {
                "available": False,
                "error_code": "needs_nous_auth",
                "error_message": str(exc),
            },
        )
    except ReignMailApiError as exc:
        available = exc.code != "not_enabled"
        return _ok(
            rid,
            {
                "available": available,
                "error_code": exc.code,
                "error_message": str(exc),
            },
        )
    except ReignMailTimeoutError as exc:
        return _ok(
            rid,
            {
                "available": True,
                "error_code": "timeout",
                "error_message": str(exc),
            },
        )
    except ReignMailUnavailableError as exc:
        return _ok(
            rid,
            {
                "available": True,
                "error_code": "unavailable",
                "error_message": str(exc),
            },
        )

    return _ok(
        rid,
        {
            "available": True,
            "view": res.view,
            "links": res.links,
            "expires_at": res.expires_at,
            "sync_state": res.sync_state,
        },
    )


@method("reign_mail.status")
@_profile_scoped
def _handle_reign_mail_status(rid, params):
    return _run_control(rid, {"kind": "status"})


@method("reign_mail.control")
@_profile_scoped
def _handle_reign_mail_control(rid, params):
    action = params.get("action") if isinstance(params, dict) else None
    if not isinstance(action, dict) or not isinstance(action.get("kind"), str) or not action["kind"].strip():
        return _err(rid, -32602, "action must be an object with a non-empty 'kind'")
    return _run_control(rid, action)


def register(server_mod):
    bind_module(globals(), server_mod, skip=("_",))
    server_mod._LONG_HANDLERS = server_mod._LONG_HANDLERS | _registry.names()
