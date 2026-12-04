from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest

from api.domain.jobs import Job, JobKind, JobOutcome, JobStatus
from api.domain.models import Actor, DomainError, PaymentMode, PaymentStatus, Role
from api.domain.payments import (
    ClaimInput,
    ReconciliationContext,
    ReconciliationDecision,
)
from api.repo.base import Repository
from api.repo.local import emulator_repository
from api.repo.memory import MemoryRepository
from api.services.job_handlers import ReconcileClaimHandler
from api.services.jobs import JobService
from api.services.payments import PaymentService


class Clock:
    def __init__(self) -> None:
        self.value = datetime(2026, 12, 1, 7, tzinfo=UTC)

    def now(self) -> datetime:
        return self.value


class ScriptedMatch:
    def evaluate(self, context: ReconciliationContext) -> ReconciliationDecision:
        return ReconciliationDecision(PaymentStatus.VERIFIED, ("R1",))


def environment(
    storage: str,
) -> tuple[JobService, PaymentService, Repository, Actor, Clock, Job]:
    clock, sid = Clock(), "test-" + uuid4().hex
    repo: Repository
    if storage == "firestore":
        database = emulator_repository("demo-selleros-local")
        database.client.collection("sellers").document(sid).collection(
            "members"
        ).document("owner").set({"role": "owner"})
        repo = database
    else:
        memory = MemoryRepository()
        memory.seed_member(sid, "owner", Role.OWNER)
        repo = memory
    actor = Actor("owner", sid, Role.OWNER)
    jobs = JobService(repo, clock=clock)
    payments = PaymentService(
        repo,
        clock=clock,
        reference_key=b"synthetic-reference-key-for-tests-only",
        reconciler=ScriptedMatch(),
        claim_scheduler=jobs.stage_claim_event,
    )
    jobs.handlers[JobKind.INVESTIGATE_CLAIM] = ReconcileClaimHandler(payments)
    product = payments.create_product(actor, "p", "Synthetic box", 500000, 470000, 1)
    payments.import_statement_csv(
        actor,
        "csv",
        "txn_id,amount,timestamp,sender_last4\nTXN-A1,5000,2026-12-01T12:00:00+05:00,1234\n",
    )
    order = payments.confirm_order(
        actor, "o", "customer", [(product.id, 1)], PaymentMode.PREPAID
    )
    payments.record_claim(
        actor,
        "claim",
        order.id,
        order.version,
        ClaimInput("TXN-A1", 500000, clock.now(), "receipt", "a" * 64, "1234"),
    )
    return jobs, payments, repo, actor, clock, jobs.due_jobs(actor)[0]


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_outbox_claim_event_repository_parity(storage: str) -> None:
    jobs, payments, repo, actor, clock, job = environment(storage)
    assert repo.run(actor.seller_id, lambda uow: uow.get_queue_size()) == 1
    done = jobs.run_once(actor, job.id, "worker")
    assert (
        done is not None
        and done.status == JobStatus.SUCCEEDED
        and done.result_ref is not None
    )
    assert (
        payments.get_order(actor, done.result_ref).payment_status
        == PaymentStatus.VERIFIED
    )
    assert repo.run(actor.seller_id, lambda uow: uow.get_queue_size()) == 0
    restarted = JobService(repo, clock=clock)
    assert restarted.get_job(actor, job.id).status == JobStatus.SUCCEEDED
    assert restarted.lease(actor, job.id, "again") is None


def test_firestore_worker_crash_after_payment_commit_does_not_allocate_twice() -> None:
    jobs, _, repo, actor, clock, job = environment("firestore")
    actual = jobs.handlers[JobKind.INVESTIGATE_CLAIM]

    class Crash:
        calls = 0

        def execute(self, work: Job, who: Actor, idempotency_key: str) -> JobOutcome:
            result = actual.execute(work, who, idempotency_key)
            self.calls += 1
            if self.calls == 1:
                raise SystemExit("synthetic crash after commit")
            return result

    jobs.handlers[JobKind.INVESTIGATE_CLAIM] = Crash()
    with pytest.raises(SystemExit):
        jobs.run_once(actor, job.id, "one")
    clock.value += timedelta(seconds=31)
    result = jobs.run_once(actor, job.id, "two")
    assert (
        result is not None
        and result.status == JobStatus.SUCCEEDED
        and result.result_ref is not None
    )
    oid = result.result_ref
    allocations = repo.run(actor.seller_id, lambda uow: uow.allocations_for_order(oid))
    assert len(allocations) == 1
    assert (
        len(
            [
                event
                for event in jobs.list_audit(actor, limit=100)
                if event.action == "payment.verified"
            ]
        )
        == 1
    )


def test_firestore_outbox_capacity_and_lease_races() -> None:
    jobs, _, repo, actor, _, job = environment("firestore")

    def enqueue(index: int) -> bool:
        try:
            jobs.enqueue_reinvestigation(
                actor, f"enqueue-{index}", job.target_id, job.target_version
            )
            return True
        except DomainError as exc:
            assert exc.code in {"queue_full", "transaction_conflict"}
            return False

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(enqueue, range(16)))
    size = repo.run(actor.seller_id, lambda uow: uow.get_queue_size())
    assert size == 1 + sum(results) <= 10
    with ThreadPoolExecutor(max_workers=4) as pool:
        leases = list(
            pool.map(lambda i: jobs.lease(actor, job.id, f"worker-{i}"), range(4))
        )
    assert sum(work is not None for work in leases) == 1
