"""Tenant-scoped durable outbox and cooperative worker lifecycle."""

import json
from collections.abc import Mapping
from dataclasses import replace
from datetime import timedelta
from hashlib import sha256

from api.domain.jobs import (
    ACTIVE,
    LEASE_TIME,
    MAX_ATTEMPTS,
    MAX_JOB_TIME,
    MAX_PENDING,
    REVIEW_CODES,
    TERMINAL,
    Job,
    JobFence,
    JobHandler,
    JobKind,
    JobOutcome,
    JobStatus,
)
from api.domain.models import (
    Actor,
    Approval,
    DomainError,
    OrderStatus,
    PaymentMode,
    PaymentStatus,
    identifier,
    integer,
)
from api.domain.payments import PaymentClaim
from api.interfaces import Clock, IdGenerator
from api.repo.base import Repository, UnitOfWork
from api.services.commerce import CommerceService
from api.services.execution import current_fence


class RetryableJobError(Exception):
    """Known transient failure; exception text is never persisted."""


class AmbiguousJobError(Exception):
    """Outcome is uncertain: do not automatically repeat an external effect."""


class NeedsHumanJobError(Exception):
    """Safe extraction cannot complete or its budget is exhausted; human review."""

    def __init__(self, reason: str = "needs_human") -> None:
        self.reason = reason if reason in REVIEW_CODES else "needs_human"
        super().__init__(self.reason)


class JobService(CommerceService):
    def __init__(
        self,
        repo: Repository,
        clock: Clock | None = None,
        ids: IdGenerator | None = None,
        *,
        handlers: Mapping[JobKind, JobHandler] | None = None,
    ) -> None:
        super().__init__(repo, clock, ids)
        self.handlers = dict(handlers or {})

    def get_job(self, actor: Actor, job_id: str) -> Job:
        def read(uow: UnitOfWork) -> Job:
            job = uow.get_job(identifier(job_id))
            if job is None:
                raise DomainError("not_found", "Job not found", 404)
            return job

        return self._read(actor, read)

    def _stage_claim_job(
        self, uow: UnitOfWork, actor: Actor, key: str, claim: PaymentClaim
    ) -> Job:
        job_id = sha256(
            json.dumps(
                [
                    actor.seller_id,
                    actor.uid,
                    "investigate_claim",
                    claim.id,
                    claim.version,
                    key,
                ]
            ).encode()
        ).hexdigest()
        return self.stage_job(
            uow, actor, job_id, JobKind.INVESTIGATE_CLAIM, claim.id, claim.version
        )

    def stage_job(
        self,
        uow: UnitOfWork,
        actor: Actor,
        job_id: str,
        kind: JobKind,
        target_id: str,
        target_version: int,
    ) -> Job:
        """Stage a fixed server-selected job in the caller's existing transaction."""
        self._check_role(actor, uow.member_role(actor.uid))
        existing = uow.get_job(job_id)
        if existing is not None:
            if (
                existing.kind,
                existing.target_id,
                existing.target_version,
                existing.requested_by,
            ) != (
                kind,
                target_id,
                target_version,
                actor.uid,
            ):
                raise DomainError(
                    "job_conflict", "Job payload does not match its identifier"
                )
            return existing
        count = uow.get_queue_size()
        if count >= MAX_PENDING:
            raise DomainError("queue_full", "Seller job queue is full", 429)
        now = self.clock.now()
        job = Job(
            job_id,
            kind,
            target_id,
            target_version,
            actor.uid,
            now,
            now + MAX_JOB_TIME,
            now,
            correlation_id=self._correlation(uow),
        )
        uow.put_job(job)
        uow.set_queue_size(count + 1)
        self._audit(uow, actor, "job.queued", job.id)
        return job

    def stage_claim_event(
        self, uow: UnitOfWork, actor: Actor, claim: PaymentClaim
    ) -> None:
        """Pure staging hook for the claim's existing transaction; never nest run()."""
        self._check_role(actor, uow.member_role(actor.uid))
        self._stage_claim_job(uow, actor, "claim_" + claim.id, claim)

    def stage_statement_event(
        self, uow: UnitOfWork, actor: Actor, references: tuple[str, ...]
    ) -> None:
        claims = {
            claim.id: claim
            for digest in references
            for claim in uow.claims_for_reference(digest)
        }
        for claim in claims.values():
            order = self._order(uow, claim.order_id)
            if (
                order.status == OrderStatus.HELD
                and order.evidence_version == claim.evidence_version
                and claim.status not in {PaymentStatus.VERIFIED, PaymentStatus.REJECTED}
            ):
                self._stage_claim_job(uow, actor, "statement_" + claim.id, claim)

    def enqueue_reinvestigation(
        self, actor: Actor, key: str, claim_id: str, expected_version: int
    ) -> Job:
        identifier(claim_id)
        integer(expected_version, minimum=1)

        def change(uow: UnitOfWork) -> Job:
            claim = uow.get_claim(claim_id)
            if claim is None:
                raise DomainError("not_found", "Payment claim not found", 404)
            order = self._order(uow, claim.order_id)
            if order.payment_mode != PaymentMode.PREPAID or order.status not in {
                OrderStatus.CONFIRMED,
                OrderStatus.HELD,
                OrderStatus.READY_FOR_APPROVAL,
                OrderStatus.APPROVED,
            }:
                raise DomainError("invalid_state", "Order cannot be reinvestigated")
            if (
                claim.version != expected_version
                or claim.evidence_version != order.evidence_version
            ):
                raise DomainError("stale_version", "Payment claim changed")
            return self._stage_claim_job(uow, actor, key, claim)

        return self._mutate(
            actor, key, "jobs.enqueue", [claim_id, expected_version], change
        )

    def due_jobs(self, actor: Actor, limit: int = 10) -> list[Job]:
        integer(limit, minimum=1)
        if limit > MAX_PENDING:
            raise DomainError("invalid_limit", "Job poll limit exceeded", 422)
        return self._read(actor, lambda uow: uow.list_due_jobs(self.clock.now(), limit))

    def request_payment_override(
        self, actor: Actor, key: str, oid: str, expected_version: int, reason: str
    ) -> Job:
        """Human reconsideration request, never a status or ledger override."""
        self.require_human()
        identifier(oid)
        integer(expected_version, minimum=1)
        if not isinstance(reason, str) or not reason.strip() or len(reason) > 1000:
            raise DomainError(
                "invalid_reason", "A reason of at most 1000 characters is required", 422
            )

        def change(uow: UnitOfWork) -> Job:
            order = self._order(uow, oid, expected_version)
            if (
                order.payment_mode != PaymentMode.PREPAID
                or order.status != OrderStatus.HELD
                or order.payment_status
                in {PaymentStatus.VERIFIED, PaymentStatus.REJECTED}
            ):
                raise DomainError(
                    "invalid_state", "Only held prepaid claims can be reconsidered"
                )
            claims = uow.current_claims_for_order(oid, order.evidence_version)
            if len(claims) != 1 or claims[0].status == PaymentStatus.REJECTED:
                raise DomainError(
                    "claim_review_required",
                    "One current non-rejected payment claim is required",
                )
            job = self._stage_claim_job(
                uow, actor, "override:" + oid + ":" + key, claims[0]
            )
            uow.put_approval(
                Approval(
                    self.ids.new_id(),
                    oid,
                    actor.uid,
                    order.evidence_version,
                    order.version,
                    self.clock.now(),
                    kind="override",
                    reason=reason.strip(),
                )
            )
            self._audit(uow, actor, "payment.override_requested", oid)
            return job

        return self._mutate(
            actor,
            key,
            "orders.override:" + oid,
            [expected_version, reason],
            change,
            owner_only=True,
        )

    def _save(
        self, uow: UnitOfWork, actor: Actor, old: Job, new: Job, action: str
    ) -> Job:
        uow.put_job(new)
        if old.status in ACTIVE and new.status in TERMINAL:
            uow.set_queue_size(uow.get_queue_size() - 1)
        self._audit(uow, actor, action, new.id)
        return new

    def lease(self, actor: Actor, job_id: str, worker_id: str) -> Job | None:
        identifier(job_id)
        identifier(worker_id)

        def change(uow: UnitOfWork) -> Job | None:
            self._check_role(actor, uow.member_role(actor.uid))
            job = uow.get_job(job_id)
            if job is None:
                raise DomainError("not_found", "Job not found", 404)
            if job.status not in {JobStatus.QUEUED, JobStatus.RUNNING}:
                return None
            now = self.clock.now()
            if (
                job.status == JobStatus.RUNNING
                and job.lease_until is not None
                and job.lease_until > now
            ):
                return None
            if now >= job.deadline or job.attempts >= MAX_ATTEMPTS:
                failed = replace(
                    job,
                    status=JobStatus.FAILED,
                    version=job.version + 1,
                    lease_owner=None,
                    lease_token=None,
                    lease_until=None,
                    finished_at=now,
                    error_code="deadline_exceeded"
                    if now >= job.deadline
                    else "attempts_exhausted",
                )
                self._save(uow, actor, job, failed, "job.failed")
                return None
            if job.status == JobStatus.QUEUED and job.not_before > now:
                return None
            leased = replace(
                job,
                status=JobStatus.RUNNING,
                attempts=job.attempts + 1,
                version=job.version + 1,
                lease_owner=worker_id,
                lease_token=sha256(
                    f"{job.id}:{job.attempts + 1}:{self.ids.new_id()}".encode()
                ).hexdigest(),
                lease_until=min(now + LEASE_TIME, job.deadline),
                error_code=None,
            )
            return self._save(
                uow,
                actor,
                job,
                leased,
                "job.started" if job.status == JobStatus.QUEUED else "job.recovered",
            )

        return self.repo.run(actor.seller_id, change)

    def renew(self, actor: Actor, job_id: str, lease_token: str) -> Job:
        def change(uow: UnitOfWork) -> Job:
            self._check_role(actor, uow.member_role(actor.uid))
            job = uow.get_job(identifier(job_id))
            now = self.clock.now()
            if (
                job is None
                or job.status != JobStatus.RUNNING
                or job.lease_token != lease_token
                or job.lease_until is None
                or job.lease_until <= now
                or job.deadline <= now
            ):
                raise DomainError("stale_lease", "Lease is no longer valid")
            renewed = replace(
                job,
                version=job.version + 1,
                lease_until=min(now + LEASE_TIME, job.deadline),
            )
            return self._save(uow, actor, job, renewed, "job.renewed")

        return self.repo.run(actor.seller_id, change)

    def _settle(
        self,
        actor: Actor,
        job_id: str,
        lease_token: str,
        outcome: JobOutcome | None,
        error: str | None,
    ) -> Job:
        def change(uow: UnitOfWork) -> Job:
            code: str | None
            self._check_role(actor, uow.member_role(actor.uid))
            job = uow.get_job(identifier(job_id))
            if (
                job is None
                or job.status != JobStatus.RUNNING
                or job.lease_token != lease_token
            ):
                raise DomainError("stale_lease", "Job lease has changed")
            now = self.clock.now()
            result_ref = outcome.result_ref if outcome else None
            not_before = job.not_before
            if job.lease_until is None or job.lease_until <= now or job.deadline <= now:
                status, code = JobStatus.WAITING_HUMAN, "completion_after_lease"
            elif outcome is not None:
                status = outcome.status
                code = (
                    (error or "needs_human")
                    if status == JobStatus.WAITING_HUMAN
                    else None
                )
            elif error == "retryable":
                jitter = (
                    int(sha256(f"{job.id}:{job.attempts}".encode()).hexdigest()[:8], 16)
                    % 1000
                    / 1000
                )
                retry_at = now + timedelta(seconds=2 ** (job.attempts - 1) + jitter)
                if job.attempts < MAX_ATTEMPTS and retry_at < job.deadline:
                    status, code, not_before = (
                        JobStatus.QUEUED,
                        "dependency_unavailable",
                        retry_at,
                    )
                else:
                    status, code = (
                        JobStatus.FAILED,
                        (
                            "attempts_exhausted"
                            if job.attempts >= MAX_ATTEMPTS
                            else "deadline_exceeded"
                        ),
                    )
            elif error == "ambiguous":
                status, code = JobStatus.WAITING_HUMAN, "ambiguous_delivery"
            else:
                status, code = JobStatus.FAILED, error or "handler_failed"
            updated = replace(
                job,
                status=status,
                version=job.version + 1,
                not_before=not_before,
                lease_owner=None,
                lease_token=None,
                lease_until=None,
                error_code=code,
                result_ref=result_ref,
                finished_at=now if status in TERMINAL else None,
            )
            return self._save(uow, actor, job, updated, "job." + status.value)

        return self.repo.run(actor.seller_id, change)

    def complete(
        self, actor: Actor, job_id: str, lease_token: str, outcome: JobOutcome
    ) -> Job:
        return self._settle(actor, job_id, lease_token, outcome, None)

    def cancel_job(
        self, actor: Actor, key: str, job_id: str, expected_version: int
    ) -> Job:
        integer(expected_version, minimum=1)

        def change(uow: UnitOfWork) -> Job:
            job = uow.get_job(identifier(job_id))
            if job is None:
                raise DomainError("not_found", "Job not found", 404)
            if job.version != expected_version:
                raise DomainError("stale_version", "Job changed")
            if job.status == JobStatus.CANCELLED:
                return job
            if job.status in TERMINAL:
                raise DomainError("job_finished", "Completed work cannot be cancelled")
            cancelled = replace(
                job,
                status=JobStatus.CANCELLED,
                version=job.version + 1,
                lease_owner=None,
                lease_token=None,
                lease_until=None,
                error_code="cancelled",
                finished_at=self.clock.now(),
            )
            return self._save(uow, actor, job, cancelled, "job.cancelled")

        # Broker cancellation revokes a worker fence; its own commit must not
        # require that fence to remain RUNNING. Membership/version checks remain.
        context_token = current_fence.set(None)
        try:
            return self._mutate(
                actor, key, "jobs.cancel:" + job_id, [expected_version], change
            )
        finally:
            current_fence.reset(context_token)

    def run_once(self, worker_actor: Actor, job_id: str, worker_id: str) -> Job | None:
        job = self.lease(worker_actor, job_id, worker_id)
        if job is None:
            return None
        token = job.lease_token
        assert token is not None
        handler = self.handlers.get(job.kind)
        role = self.repo.member_role(worker_actor.seller_id, job.requested_by)
        outcome, error = None, None
        if role is None:
            error = "membership_revoked"
        elif handler is None:
            error = "handler_unavailable"
        else:
            acting = Actor(job.requested_by, worker_actor.seller_id, role)
            context_token = current_fence.set(JobFence(acting.seller_id, job.id, token))
            try:
                result = handler.execute(job, acting, "job_" + job.id)
                if isinstance(result, JobOutcome):
                    outcome = result
                else:
                    error = "handler_failed"
            except RetryableJobError:
                error = "retryable"
            except AmbiguousJobError:
                error = "ambiguous"
            except NeedsHumanJobError as exc:
                outcome = JobOutcome(JobStatus.WAITING_HUMAN)
                error = exc.reason
            except DomainError as exc:
                error = (
                    "retryable"
                    if exc.code
                    in {
                        "database_unavailable",
                        "transaction_conflict",
                        "storage_unavailable",
                        "sales_context_changed",
                    }
                    else "handler_rejected"
                )
            except Exception:  # noqa: BLE001 -- durable worker boundary stores only a safe error code
                error = "handler_failed"
            finally:
                current_fence.reset(context_token)
        try:
            return self._settle(worker_actor, job.id, token, outcome, error)
        except DomainError as exc:
            if exc.code != "stale_lease":
                raise
            return self.get_job(worker_actor, job.id)
