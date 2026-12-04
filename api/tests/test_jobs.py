from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import UTC, datetime, timedelta

import pytest

from api.domain.jobs import Job, JobKind, JobOutcome, JobStatus
from api.domain.models import Actor, DomainError, PaymentMode, Role
from api.domain.payments import ClaimInput
from api.repo.memory import MemoryRepository
from api.services.jobs import (
    AmbiguousJobError,
    JobService,
    NeedsHumanJobError,
    RetryableJobError,
)


@pytest.mark.parametrize(
    "reason,expected",
    [
        ("ai_response_parts", "ai_response_parts"),
        ("PRIVATE RECEIPT CONTENT", "needs_human"),
    ],
)
def test_review_reason_is_allowlisted_and_persisted(reason: str, expected: str) -> None:
    class Review:
        def execute(self, job: Job, actor: Actor, idempotency_key: str) -> JobOutcome:
            raise NeedsHumanJobError(reason)

    jobs, _, _, actor, _, cid = setup()
    jobs.handlers[JobKind.INVESTIGATE_CLAIM] = Review()
    job = jobs.enqueue_reinvestigation(actor, "review", cid, 1)
    result = jobs.run_once(actor, job.id, "worker")
    assert result is not None and result.status == JobStatus.WAITING_HUMAN
    assert result.error_code == expected


from api.services.payments import PaymentService


class Clock:
    def __init__(self) -> None:
        self.value = datetime(2026, 12, 1, 7, tzinfo=UTC)

    def now(self) -> datetime:
        return self.value

    def advance(self, seconds: float) -> None:
        self.value += timedelta(seconds=seconds)


class Success:
    def execute(self, job: Job, actor: Actor, idempotency_key: str) -> JobOutcome:
        return JobOutcome(result_ref=job.target_id)


def setup() -> tuple[JobService, PaymentService, MemoryRepository, Actor, Clock, str]:
    clock, repo = Clock(), MemoryRepository()
    actor = Actor("owner", "seller", Role.OWNER)
    repo.seed_member(actor.seller_id, actor.uid, Role.OWNER)
    payments = PaymentService(
        repo, clock=clock, reference_key=b"synthetic-reference-key-for-tests-only"
    )
    p = payments.create_product(actor, "p", "Box", 500000, 470000, 2)
    order = payments.confirm_order(
        actor, "o", "customer", [(p.id, 1)], PaymentMode.PREPAID
    )
    claim = payments.record_claim(
        actor,
        "c",
        order.id,
        order.version,
        ClaimInput("TXN-A1", 500000, clock.now(), "receipt", "a" * 64),
    )
    jobs = JobService(
        repo, clock=clock, handlers={JobKind.INVESTIGATE_CLAIM: Success()}
    )
    return jobs, payments, repo, actor, clock, claim.id


def test_enqueue_replay_and_success_release_capacity() -> None:
    jobs, _, repo, actor, _, cid = setup()
    job = jobs.enqueue_reinvestigation(actor, "enqueue", cid, 1)
    assert job.status == JobStatus.QUEUED
    assert jobs.enqueue_reinvestigation(actor, "enqueue", cid, 1) == job
    assert len(jobs.due_jobs(actor)) == 1
    done = jobs.run_once(actor, job.id, "worker-one")
    assert done is not None and done.status == JobStatus.SUCCEEDED
    with repo.transaction("seller") as data:
        assert data.queue_size == 0
        assert len(data.outbox) == 1


def test_queue_capacity_is_transactional() -> None:
    jobs, _, repo, actor, _, cid = setup()

    def attempt(i: int) -> bool:
        try:
            jobs.enqueue_reinvestigation(actor, f"e-{i}", cid, 1)
            return True
        except DomainError as exc:
            assert exc.status == 429
            return False

    with ThreadPoolExecutor(max_workers=10) as pool:
        accepted = list(pool.map(attempt, range(25)))
    assert sum(accepted) == 10
    with repo.transaction("seller") as data:
        assert data.queue_size == 10 and len(data.outbox) == 10


def test_only_one_worker_can_lease_a_job() -> None:
    jobs, _, _, actor, _, cid = setup()
    job = jobs.enqueue_reinvestigation(actor, "e", cid, 1)
    with ThreadPoolExecutor(max_workers=8) as pool:
        leases = list(
            pool.map(lambda i: jobs.lease(actor, job.id, f"worker-{i}"), range(12))
        )
    assert sum(lease is not None for lease in leases) == 1


def test_expired_lease_recovery_fences_old_worker() -> None:
    jobs, _, _, actor, clock, cid = setup()
    job = jobs.enqueue_reinvestigation(actor, "e", cid, 1)
    first = jobs.lease(actor, job.id, "one")
    assert first is not None
    clock.advance(31)
    second = jobs.lease(actor, job.id, "two")
    assert second is not None and second.lease_token != first.lease_token
    with pytest.raises(DomainError):
        jobs.complete(actor, job.id, first.lease_token or "missing", JobOutcome())
    jobs.complete(actor, job.id, second.lease_token or "missing", JobOutcome())


def test_transient_retries_are_bounded_and_delayed() -> None:
    class Transient:
        def execute(self, job: Job, actor: Actor, idempotency_key: str) -> JobOutcome:
            raise RetryableJobError("private provider response")

    jobs, _, repo, actor, clock, cid = setup()
    jobs.handlers[JobKind.INVESTIGATE_CLAIM] = Transient()
    job = jobs.enqueue_reinvestigation(actor, "e", cid, 1)
    for attempt in range(3):
        result = jobs.run_once(actor, job.id, "worker")
        assert result is not None
        if attempt < 2:
            assert result.status == JobStatus.QUEUED and result.not_before > clock.now()
            assert jobs.lease(actor, job.id, "worker") is None
            clock.advance(10)
    assert (
        result is not None
        and result.status == JobStatus.FAILED
        and result.attempts == 3
    )
    assert "private" not in repr(result)
    with repo.transaction("seller") as data:
        assert data.queue_size == 0


def test_ambiguous_work_never_retries_automatically() -> None:
    class Ambiguous:
        def execute(self, job: Job, actor: Actor, idempotency_key: str) -> JobOutcome:
            raise AmbiguousJobError()

    jobs, _, repo, actor, clock, cid = setup()
    jobs.handlers[JobKind.INVESTIGATE_CLAIM] = Ambiguous()
    job = jobs.enqueue_reinvestigation(actor, "e", cid, 1)
    result = jobs.run_once(actor, job.id, "worker")
    assert result is not None and result.status == JobStatus.WAITING_HUMAN
    clock.advance(90)
    assert jobs.lease(actor, job.id, "another") is None
    with repo.transaction("seller") as data:
        assert data.queue_size == 1


def test_cancelled_worker_cannot_mutate_business_state() -> None:
    jobs, payments, repo, actor, _, cid = setup()

    class CancelThenAct:
        def execute(self, job: Job, who: Actor, idempotency_key: str) -> JobOutcome:
            jobs.cancel_job(actor, "cancel", job.id, job.version)
            payments.create_product(who, idempotency_key, "Must not exist", 100, 100, 1)
            return JobOutcome()

    jobs.handlers[JobKind.INVESTIGATE_CLAIM] = CancelThenAct()
    job = jobs.enqueue_reinvestigation(actor, "e", cid, 1)
    result = jobs.run_once(actor, job.id, "worker")
    assert result is not None and result.status == JobStatus.CANCELLED
    with repo.transaction("seller") as data:
        assert len(data.products) == 1 and data.queue_size == 0


def test_expired_deadline_does_not_execute_handler() -> None:
    jobs, _, repo, actor, clock, cid = setup()
    job = jobs.enqueue_reinvestigation(actor, "e", cid, 1)
    clock.advance(121)
    assert jobs.lease(actor, job.id, "worker") is None
    assert jobs.get_job(actor, job.id).status == JobStatus.FAILED
    with repo.transaction("seller") as data:
        assert data.queue_size == 0


def test_context_clears_after_worker_and_missing_handler_fails_closed() -> None:
    jobs, payments, repo, actor, _, cid = setup()
    jobs.handlers.clear()
    job = jobs.enqueue_reinvestigation(actor, "e", cid, 1)
    result = jobs.run_once(actor, job.id, "worker")
    assert result is not None and result.status == JobStatus.FAILED
    payments.create_product(actor, "outside", "Allowed outside worker", 100, 100, 1)
    with repo.transaction("seller") as data:
        assert len(data.products) == 2


def test_crash_after_business_commit_recovers_without_duplicate_effect() -> None:
    jobs, payments, repo, actor, clock, cid = setup()

    class CrashAfterCommit:
        calls = 0

        def execute(self, job: Job, who: Actor, idempotency_key: str) -> JobOutcome:
            product = payments.create_product(who, idempotency_key, "Once", 100, 100, 1)
            self.calls += 1
            if self.calls == 1:
                raise SystemExit("synthetic worker crash")
            return JobOutcome(result_ref=product.id)

    jobs.handlers[JobKind.INVESTIGATE_CLAIM] = CrashAfterCommit()
    job = jobs.enqueue_reinvestigation(actor, "e", cid, 1)
    with pytest.raises(SystemExit):
        jobs.run_once(actor, job.id, "one")
    assert jobs.get_job(actor, job.id).status == JobStatus.RUNNING
    clock.advance(31)
    result = jobs.run_once(actor, job.id, "two")
    assert (
        result is not None
        and result.status == JobStatus.SUCCEEDED
        and result.attempts == 2
    )
    with repo.transaction("seller") as data:
        assert len(data.products) == 2 and data.queue_size == 0
        assert (
            len([event for event in data.audit if event.action == "product.created"])
            == 2
        )


def test_heartbeat_and_exhausted_crashed_leases() -> None:
    jobs, _, repo, actor, clock, cid = setup()
    job = jobs.enqueue_reinvestigation(actor, "e", cid, 1)
    first = jobs.lease(actor, job.id, "one")
    assert first is not None and first.lease_token is not None
    clock.advance(20)
    renewed = jobs.renew(actor, job.id, first.lease_token)
    assert (
        renewed.lease_until is not None
        and renewed.lease_until > clock.now() + timedelta(seconds=20)
    )
    for worker in ("two", "three"):
        clock.advance(31)
        assert jobs.lease(actor, job.id, worker) is not None
    clock.advance(31)
    assert jobs.lease(actor, job.id, "four") is None
    assert jobs.get_job(actor, job.id).status == JobStatus.FAILED
    with repo.transaction("seller") as data:
        assert data.queue_size == 0


def test_late_mutation_fenced_and_late_completion_requires_review() -> None:
    jobs, payments, repo, actor, clock, cid = setup()

    class Slow:
        def execute(self, job: Job, who: Actor, idempotency_key: str) -> JobOutcome:
            clock.advance(31)
            payments.create_product(who, idempotency_key, "Must not exist", 100, 100, 1)
            return JobOutcome()

    jobs.handlers[JobKind.INVESTIGATE_CLAIM] = Slow()
    job = jobs.enqueue_reinvestigation(actor, "e", cid, 1)
    result = jobs.run_once(actor, job.id, "one")
    assert result is not None and result.status == JobStatus.WAITING_HUMAN
    assert result.error_code == "completion_after_lease"
    with repo.transaction("seller") as data:
        assert len(data.products) == 1


def test_worker_cannot_switch_tenant_even_with_membership_in_both() -> None:
    jobs, payments, repo, actor, _, cid = setup()
    repo.seed_member("seller-b", actor.uid, Role.OWNER)

    class SwitchTenant:
        def execute(self, job: Job, who: Actor, idempotency_key: str) -> JobOutcome:
            payments.create_product(
                Actor(who.uid, "seller-b", Role.OWNER),
                idempotency_key,
                "Blocked",
                100,
                100,
                1,
            )
            return JobOutcome()

    jobs.handlers[JobKind.INVESTIGATE_CLAIM] = SwitchTenant()
    job = jobs.enqueue_reinvestigation(actor, "e", cid, 1)
    result = jobs.run_once(actor, job.id, "worker")
    assert result is not None and result.status == JobStatus.FAILED
    with repo.transaction("seller-b") as data:
        assert not data.products


def test_claim_and_outbox_event_commit_together() -> None:
    jobs, payments, repo, actor, clock, _ = setup()
    payments.claim_scheduler = jobs.stage_claim_event
    p = payments.list_products(actor)[0]
    order = payments.confirm_order(
        actor, "o2", "second", [(p.id, 1)], PaymentMode.PREPAID
    )
    claim = payments.record_claim(
        actor,
        "new",
        order.id,
        order.version,
        ClaimInput("TXN-B2", 500000, clock.now(), "second", "b" * 64),
    )
    with repo.transaction("seller") as data:
        assert (
            data.payment_claims[claim.id].evidence_version
            == data.orders[order.id].evidence_version
        )
        assert data.queue_size == 1
        assert next(iter(data.outbox.values())).target_id == claim.id


def test_failed_atomic_event_rolls_back_claim_and_job() -> None:
    from api.domain.payments import PaymentClaim
    from api.repo.base import UnitOfWork

    jobs, payments, repo, actor, clock, _ = setup()

    def fail(uow: UnitOfWork, who: Actor, claim: PaymentClaim) -> None:
        jobs.stage_claim_event(uow, who, claim)
        raise RuntimeError("synthetic failure")

    payments.claim_scheduler = fail
    p = payments.list_products(actor)[0]
    order = payments.confirm_order(
        actor, "o2", "second", [(p.id, 1)], PaymentMode.PREPAID
    )
    with pytest.raises(RuntimeError):
        payments.record_claim(
            actor,
            "new",
            order.id,
            order.version,
            ClaimInput("TXN-B2", 500000, clock.now(), "second", "b" * 64),
        )
    with repo.transaction("seller") as data:
        assert data.queue_size == 0 and not data.outbox
        assert len(data.payment_claims) == 1
        assert data.orders[order.id].evidence_version == 0


def test_job_codec_and_immutable_payload() -> None:
    from api.repo.codec import decode, decode_result, encode, encode_result

    jobs, _, repo, actor, _, cid = setup()
    job = jobs.enqueue_reinvestigation(actor, "e", cid, 1)
    assert "next_attempt" in encode(job) and "not_before" not in encode(job)
    assert decode(Job, encode(job)) == job
    assert decode_result(encode_result(job)) == job
    with pytest.raises(DomainError):
        repo.run(
            "seller",
            lambda uow: uow.put_job(
                replace(job, target_id="wrong", version=job.version + 1)
            ),
        )


def test_requested_membership_is_rechecked_before_handler(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    jobs, _, repo, worker, _, cid = setup()
    repo.seed_member("seller", "requester", Role.STAFF)
    requester = Actor("requester", "seller", Role.STAFF)
    job = jobs.enqueue_reinvestigation(requester, "e", cid, 1)
    original = repo.member_role

    def revoked(sid: str, uid: str) -> Role | None:
        return None if uid == "requester" else original(sid, uid)

    monkeypatch.setattr(repo, "member_role", revoked)
    result = jobs.run_once(worker, job.id, "worker")
    assert result is not None and result.status == JobStatus.FAILED
    assert result.error_code == "membership_revoked"
    with repo.transaction("seller") as data:
        assert data.queue_size == 0


def test_app_rejects_different_job_and_business_repositories() -> None:
    from api.app import create_app
    from api.settings import Settings

    jobs, payments, _, _, _, _ = setup()
    with pytest.raises(ValueError):
        create_app(
            Settings(app_env="test"),
            commerce=payments,
            jobs=JobService(MemoryRepository()),
        )
    assert (
        create_app(Settings(app_env="test"), commerce=payments, jobs=jobs).state.jobs
        is jobs
    )
