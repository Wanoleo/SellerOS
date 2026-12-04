import os
from datetime import UTC, datetime
from typing import Any, Protocol

from api.domain.models import DomainError, identifier
from api.security.emulator import require_loopback_host


class TokenVerifier(Protocol):
    def verify(self, token: str) -> str:
        """Return a verified Firebase user ID, never a role or tenant supplied by a client."""
        ...


class FirebaseTokenVerifier:
    """Uses an explicitly initialized Firebase app; never loads credentials on import."""

    def __init__(self, firebase_app: object) -> None:
        self.firebase_app = firebase_app

    def _verified_claims(self, token: str) -> dict[str, Any]:
        from firebase_admin import auth  # type: ignore[import-untyped]  # SDK has no typing marker

        try:
            claims = auth.verify_id_token(
                token, app=self.firebase_app, check_revoked=True
            )
        except (
            auth.InvalidIdTokenError,
            auth.ExpiredIdTokenError,
            auth.RevokedIdTokenError,
            auth.UserDisabledError,
            ValueError,
        ) as exc:
            raise DomainError(
                "unauthorized", "Invalid authentication token", 401
            ) from exc
        except Exception as exc:
            raise DomainError(
                "auth_unavailable", "Authentication service unavailable", 503
            ) from exc
        uid = claims.get("uid")
        if not isinstance(uid, str):
            raise DomainError("unauthorized", "Invalid authentication token", 401)
        try:
            return dict(claims) | {"uid": identifier(uid)}
        except DomainError as exc:
            raise DomainError(
                "unauthorized", "Invalid authentication token", 401
            ) from exc

    def verify(self, token: str) -> str:
        return str(self._verified_claims(token)["uid"])

    def verify_recent(self, token: str) -> str:
        claims = self._verified_claims(token)
        authenticated_at = claims.get("auth_time")
        now = int(datetime.now(UTC).timestamp())
        if (
            type(authenticated_at) is not int
            or not -30 <= now - authenticated_at <= 300
        ):
            raise DomainError(
                "reauthentication_required",
                "Sign in again to authorize this privacy action",
                401,
            )
        return str(claims["uid"])


class EmulatorTokenVerifier(FirebaseTokenVerifier):
    def __init__(self, firebase_app: object, expected_host: str) -> None:
        super().__init__(firebase_app)
        self.expected_host = require_loopback_host(expected_host)

    def _verified_claims(self, token: str) -> dict[str, Any]:
        actual_host = os.environ.get("FIREBASE_AUTH_EMULATOR_HOST", "")
        if actual_host != self.expected_host:
            raise DomainError(
                "auth_unavailable", "Emulator authentication configuration changed", 503
            )
        require_loopback_host(actual_host)
        return super()._verified_claims(token)
