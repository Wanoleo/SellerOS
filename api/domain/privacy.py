from dataclasses import dataclass
from datetime import datetime

from api.domain.models import DomainError, identifier, integer
from api.domain.payments import digest
from api.domain.reservations import utc


@dataclass(frozen=True)
class PrivacyPolicy:
    id: str = "privacy"
    evidence_days: int = 30
    chat_days: int = 90
    version: int = 1

    def __post_init__(self) -> None:
        if self.id != "privacy":
            raise DomainError("invalid_policy", "Invalid privacy policy", 422)
        integer(self.version, minimum=1)
        for value in (self.evidence_days, self.chat_days):
            integer(value, minimum=1)
            if value > 365:
                raise DomainError(
                    "invalid_policy", "Retention must be one to 365 days", 422
                )


@dataclass(frozen=True)
class ErasureRequest:
    id: str
    requester_digest: str
    payload_digest: str
    ts: datetime
    phase: str = "objects"
    version: int = 1
    lease_token: str | None = None
    lease_until: datetime | None = None
    receipts: tuple[tuple[str, str, int, str], ...] = ()

    def __post_init__(self) -> None:
        identifier(self.id)
        digest(self.requester_digest)
        digest(self.payload_digest)
        utc(self.ts)
        integer(self.version, minimum=1)
        if self.phase not in {"objects", "documents", "final_objects", "complete"}:
            raise DomainError("invalid_erasure", "Invalid erasure phase", 422)
        if (self.lease_token is None) != (self.lease_until is None):
            raise DomainError("invalid_erasure", "Invalid erasure lease", 422)
        if self.lease_token is not None:
            identifier(self.lease_token)
        if self.lease_until is not None:
            utc(self.lease_until)
        if len(self.receipts) > 1000:
            raise DomainError("workload_limit", "Erasure requires operator review", 503)
        for key, payload, version, phase in self.receipts:
            digest(key)
            digest(payload)
            integer(version, minimum=1)
            if phase not in {"objects", "documents", "final_objects", "complete"}:
                raise DomainError("invalid_erasure", "Invalid erasure receipt", 422)


@dataclass(frozen=True)
class RetentionPlan:
    id: str
    evidence_ids: tuple[str, ...]
    messages: tuple[tuple[str, str], ...]
    policy_version: int
    skipped_active: int
    ts: datetime
    status: str = "pending"
    version: int = 1
    voice_ids: tuple[str, ...] = ()
    advisory_ids: tuple[str, ...] = ()
    conversation_ids: tuple[str, ...] = ()
    chat_before: datetime | None = None

    def __post_init__(self) -> None:
        identifier(self.id)
        utc(self.ts)
        integer(self.policy_version, minimum=1)
        integer(self.skipped_active)
        integer(self.version, minimum=1)
        if (
            len(self.evidence_ids)
            + len(self.messages)
            + len(self.voice_ids)
            + len(self.advisory_ids)
            + len(self.conversation_ids)
            > 20
            or len(self.conversation_ids) > 1
            or self.status
            not in {
                "pending",
                "complete",
            }
        ):
            raise DomainError("invalid_retention", "Invalid retention plan", 422)
        for eid in self.evidence_ids:
            identifier(eid)
        for vid in self.voice_ids:
            identifier(vid)
        for aid in self.advisory_ids:
            identifier(aid)
        for cid in self.conversation_ids:
            identifier(cid)
        if self.conversation_ids and self.chat_before is None:
            raise DomainError(
                "invalid_retention", "Conversation cutoff is required", 422
            )
        if self.chat_before is not None:
            utc(self.chat_before)
            if self.chat_before > self.ts:
                raise DomainError(
                    "invalid_retention", "Retention cutoff cannot be in the future", 422
                )
        for cid, mid in self.messages:
            identifier(cid)
            identifier(mid)
