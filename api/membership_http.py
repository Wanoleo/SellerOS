"""Fresh authenticated owner membership management; no account creation or email sends."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field, StrictInt

from api.domain.models import Actor, Membership, Role
from api.http import idempotency_key, service
from api.privacy_http import recent_identity
from api.services.commerce import CommerceService
from api.services.membership import MembershipService

router = APIRouter(prefix="/sellers/{sid}/members")
UID = Annotated[str, Depends(recent_identity)]
Backend = Annotated[CommerceService, Depends(service)]
Key = Annotated[str, Depends(idempotency_key)]


class MembershipRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    expected_version: StrictInt = Field(ge=0)
    role: Literal["staff"] | None


@router.get("", response_model=list[Membership])
def list_members(
    sid: str,
    uid: UID,
    backend: Backend,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    cursor: str | None = None,
) -> list[Membership]:
    return MembershipService(backend.repo, clock=backend.clock).list_members(
        Actor(uid, sid, Role.OWNER), limit, cursor
    )


@router.put("/{member_uid}", response_model=Membership)
def change_member(
    sid: str,
    member_uid: str,
    uid: UID,
    backend: Backend,
    key: Key,
    payload: MembershipRequest,
) -> Membership:
    return MembershipService(backend.repo, clock=backend.clock).change(
        Actor(uid, sid, Role.OWNER),
        key,
        member_uid,
        payload.expected_version,
        payload.role,
    )
