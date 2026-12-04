"""Fresh-owner privacy authorization; erasure receipts survive membership removal."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel, ConfigDict, Field, StrictInt, field_validator

from api.domain.models import Actor, DomainError, Role, identifier
from api.domain.privacy import ErasureRequest, PrivacyPolicy, RetentionPlan
from api.http import bearer, idempotency_key
from api.security.limits import SlidingWindowLimiter
from api.services.privacy import PrivacyService

router = APIRouter(prefix="/sellers/{sid}/privacy")


class Version(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expected_version: StrictInt = Field(ge=1)


class PolicyRequest(Version):
    evidence_days: StrictInt = Field(ge=1, le=365)
    chat_days: StrictInt = Field(ge=1, le=365)


class ErasureBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    confirm: Literal[True]
    reason: str = Field(min_length=1, max_length=1000)

    @field_validator("confirm", mode="before")
    @classmethod
    def explicit_confirmation(cls, value: object) -> object:
        if value is not True:
            raise ValueError("Explicit boolean confirmation is required")
        return value


def privacy(request: Request) -> PrivacyService:
    result: PrivacyService | None = request.app.state.privacy
    if result is None:
        raise DomainError(
            "privacy_unavailable", "Privacy storage is not configured", 503
        )
    return result


def recent_identity(
    sid: str,
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> str:
    if (
        credentials is None
        or not credentials.credentials
        or len(credentials.credentials) > 8192
    ):
        raise DomainError("unauthorized", "Bearer authentication required", 401)
    verifier = request.app.state.token_verifier
    recent = getattr(verifier, "verify_recent", None)
    if recent is None:
        raise DomainError(
            "reauthentication_unavailable",
            "Fresh authentication verification is not configured",
            503,
        )
    uid = identifier(recent(credentials.credentials))
    limits: SlidingWindowLimiter = request.app.state.privacy_limits
    limits.consume(identifier(sid) + ":" + uid)
    return uid


UID = Annotated[str, Depends(recent_identity)]
Privacy = Annotated[PrivacyService, Depends(privacy)]
Key = Annotated[str, Depends(idempotency_key)]


def request_view(record: ErasureRequest) -> dict[str, object]:
    return {
        "id": record.id,
        "phase": record.phase,
        "version": record.version,
        "requested_at": record.ts,
        "lease_until": record.lease_until,
    }


@router.get("/export")
def export_page(
    sid: str,
    uid: UID,
    backend: Privacy,
    collection: str,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    cursor: str | None = None,
    conversation_id: str | None = None,
) -> dict[str, object]:
    return backend.export(
        Actor(uid, sid, Role.OWNER), collection, limit, cursor, conversation_id
    )


@router.get("/policy", response_model=PrivacyPolicy)
def get_policy(sid: str, uid: UID, backend: Privacy) -> PrivacyPolicy:
    return backend.get_policy(Actor(uid, sid, Role.OWNER))


@router.put("/policy", response_model=PrivacyPolicy)
def set_policy(
    sid: str, uid: UID, backend: Privacy, key: Key, payload: PolicyRequest
) -> PrivacyPolicy:
    return backend.set_policy(Actor(uid, sid, Role.OWNER), key, **payload.model_dump())


@router.post("/erasure", status_code=202)
def request_erasure(
    sid: str, uid: UID, backend: Privacy, key: Key, payload: ErasureBody
) -> dict[str, object]:
    return request_view(
        backend.request_erasure(Actor(uid, sid, Role.OWNER), key, payload.reason)
    )


@router.get("/erasure/{rid}")
def erasure_status(sid: str, rid: str, uid: UID, backend: Privacy) -> dict[str, object]:
    return request_view(backend.status(sid, uid, rid))


@router.post("/erasure/{rid}/advance", status_code=202)
def advance_erasure(
    sid: str, rid: str, uid: UID, backend: Privacy, key: Key, payload: Version
) -> dict[str, object]:
    return request_view(backend.advance(sid, uid, rid, key, payload.expected_version))


@router.post("/retention/purge", response_model=RetentionPlan)
def purge_retention(
    sid: str, uid: UID, backend: Privacy, key: Key, payload: Version
) -> RetentionPlan:
    return backend.purge_expired(
        Actor(uid, sid, Role.OWNER), key, payload.expected_version
    )
