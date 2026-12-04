"""Durable work metadata. Payloads contain opaque references, never customer text."""

from dataclasses import dataclass
from datetime import datetime, timedelta
from enum import StrEnum
from typing import Protocol

from api.domain.models import Actor, DomainError, identifier, integer

MAX_PENDING = 10
MAX_ATTEMPTS = 3  # Initial execution plus two transient retries.
MAX_JOB_TIME = timedelta(seconds=120)
LEASE_TIME = timedelta(seconds=30)


class JobKind(StrEnum):
    TRANSCRIBE_VOICE = "transcribe_voice"
    EXTRACT_RECEIPT = "extract_receipt"
    INVESTIGATE_CLAIM = "investigate_claim"
    SALES_MESSAGE = "sales_message"
    BUSINESS_ADVISORY = "business_advisory"


class JobStatus(StrEnum):
    QUEUED = "queued"
    RUNNING = "running"
    WAITING_HUMAN = "waiting_human"
    SUCCEEDED = "succeeded"
    FAILED = "failed"
    CANCELLED = "cancelled"


ACTIVE = {JobStatus.QUEUED, JobStatus.RUNNING, JobStatus.WAITING_HUMAN}
TERMINAL = {JobStatus.SUCCEEDED, JobStatus.FAILED, JobStatus.CANCELLED}
REVIEW_CODES = {
    "advisory_fields_invalid",
    "sales_photo_unavailable",
    "sales_photo_catalog_limit",
    "sales_catalog_limit",
    "sales_response_invalid",
    "ai_response_size",
    "ai_response_incomplete",
    "ai_response_parts",
    "ai_response_malformed",
    "ai_budget_exhausted",
    "receipt_fields_missing",
    "receipt_fields_invalid",
    "voice_fields_invalid",
}
ERROR_CODES = {
    *REVIEW_CODES,
    "dependency_unavailable",
    "attempts_exhausted",
    "deadline_exceeded",
    "handler_unavailable",
    "handler_failed",
    "handler_rejected",
    "membership_revoked",
    "ambiguous_delivery",
    "completion_after_lease",
    "needs_human",
    "cancelled",
}


def utc(value: datetime) -> None:
    if not isinstance(value, datetime) or value.utcoffset() != timedelta(0):
        raise DomainError("invalid_job", "UTC job timestamps required", 422)


@dataclass(frozen=True)
class Job:
    id: str
    kind: JobKind
    target_id: str
    target_version: int
    requested_by: str
    accepted_at: datetime
    deadline: datetime
    not_before: datetime
    status: JobStatus = JobStatus.QUEUED
    attempts: int = 0
    version: int = 1
    lease_owner: str | None = None
    lease_token: str | None = None
    lease_until: datetime | None = None
    result_ref: str | None = None
    error_code: str | None = None
    finished_at: datetime | None = None
    correlation_id: str | None = None

    def __post_init__(self) -> None:
        for value in (self.id, self.target_id, self.requested_by):
            identifier(value)
        integer(self.target_version, minimum=1)
        integer(self.version, minimum=1)
        integer(self.attempts)
        if self.correlation_id is not None:
            identifier(self.correlation_id)
        if (
            not isinstance(self.kind, JobKind)
            or not isinstance(self.status, JobStatus)
            or self.attempts > MAX_ATTEMPTS
        ):
            raise DomainError("invalid_job", "Invalid job state", 422)
        for timestamp in (self.accepted_at, self.deadline, self.not_before):
            utc(timestamp)
        if (
            not timedelta(0) < self.deadline - self.accepted_at <= MAX_JOB_TIME
            or not self.accepted_at <= self.not_before <= self.deadline
        ):
            raise DomainError("invalid_job", "Job deadline is not bounded", 422)
        if self.status == JobStatus.RUNNING:
            if (
                self.lease_owner is None
                or self.lease_token is None
                or self.lease_until is None
            ):
                raise DomainError("invalid_job", "Running job requires a lease", 422)
            identifier(self.lease_owner)
            identifier(self.lease_token)
            utc(self.lease_until)
            if (
                not self.accepted_at < self.lease_until <= self.deadline
                or self.attempts < 1
            ):
                raise DomainError("invalid_job", "Invalid job lease", 422)
        elif any(
            v is not None
            for v in (self.lease_owner, self.lease_token, self.lease_until)
        ):
            raise DomainError("invalid_job", "Inactive lease must be cleared", 422)
        if self.result_ref is not None:
            identifier(self.result_ref)
        if self.error_code is not None and self.error_code not in ERROR_CODES:
            raise DomainError("invalid_job", "Unsafe job error code", 422)
        if (self.status in TERMINAL) != (self.finished_at is not None):
            raise DomainError(
                "invalid_job", "Terminal job requires completion timestamp", 422
            )
        if self.finished_at is not None:
            utc(self.finished_at)


@dataclass(frozen=True)
class JobOutcome:
    status: JobStatus = JobStatus.SUCCEEDED
    result_ref: str | None = None

    def __post_init__(self) -> None:
        if not isinstance(self.status, JobStatus) or self.status not in {
            JobStatus.SUCCEEDED,
            JobStatus.WAITING_HUMAN,
        }:
            raise DomainError("invalid_job", "Invalid handler outcome", 503)
        if self.result_ref is not None:
            identifier(self.result_ref)


@dataclass(frozen=True)
class JobFence:
    seller_id: str
    job_id: str
    lease_token: str

    def __post_init__(self) -> None:
        for value in (self.seller_id, self.job_id, self.lease_token):
            identifier(value)


class JobHandler(Protocol):
    def execute(self, job: Job, actor: Actor, idempotency_key: str) -> JobOutcome: ...


def check_job_update(old: Job | None, new: Job) -> None:
    if old is None:
        if new.status != JobStatus.QUEUED or new.version != 1 or new.attempts != 0:
            raise DomainError("invalid_job", "New jobs must start queued", 503)
        return
    immutable = (
        "correlation_id",
        "id",
        "kind",
        "target_id",
        "target_version",
        "requested_by",
        "accepted_at",
        "deadline",
    )
    if any(getattr(old, name) != getattr(new, name) for name in immutable):
        raise DomainError("immutable_job", "Job payload is immutable")
    transitions = {
        JobStatus.QUEUED: {JobStatus.RUNNING, JobStatus.FAILED, JobStatus.CANCELLED},
        JobStatus.RUNNING: {
            JobStatus.RUNNING,
            JobStatus.QUEUED,
            JobStatus.WAITING_HUMAN,
            *TERMINAL,
        },
        JobStatus.WAITING_HUMAN: {JobStatus.CANCELLED},
    }
    if new.version != old.version + 1 or new.status not in transitions.get(
        old.status, set()
    ):
        raise DomainError("invalid_transition", "Invalid job transition")
    if not old.attempts <= new.attempts <= old.attempts + 1:
        raise DomainError("invalid_job", "Invalid attempt counter", 503)
