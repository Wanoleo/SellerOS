from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import UTC, datetime

import pytest

from api.domain.jobs import JobFence, JobKind, JobStatus
from api.domain.models import (
    Actor,
    Approval,
    DomainError,
    OrderStatus,
    PaymentMode,
    PaymentStatus,
    Role,
    TenantData,
)
from api.domain.payments import (
    ClaimInput,
    ReconciliationContext,
    ReconciliationDecision,
)
from api.domain.state import can_dispatch
from api.repo.codec import decode, encode
from api.repo.memory import MemoryRepository
from api.services.execution import current_fence
from api.services.job_handlers import ReconcileClaimHandler
from api.services.jobs import JobService
from api.services.payments import PaymentService


class Clock:
    def now(self) -> datetime:
        return datetime(2026, 12, 1, 7, tzinfo=UTC)


class AlwaysMatch:
    def evaluate(self, context: ReconciliationContext) -> ReconciliationDecision:
        return ReconciliationDecision(PaymentStatus.VERIFIED, ("R1",))


def setup() -> tuple[JobService, PaymentService, MemoryRepository, Actor, str, int]:
    repo, clock = MemoryRepository(), Clock()
    actor = Actor("owner", "seller", Role.OWNER)
    repo.seed_member("seller", "owner", Role.OWNER)
    repo.seed_member("seller", "staff", Role.STAFF)
    payments = PaymentService(
        repo,
        clock=clock,
        reference_key=b"synthetic-reference-key-for-tests-only",
        reconciler=AlwaysMatch(),
    )
    product = payments.create_product(actor, "p", "Synthetic box", 500000, 470000, 3)
    order = payments.confirm_order(
        actor, "o", "customer", [(product.id, 1)], PaymentMode.PREPAID
    )
    payments.record_claim(
        actor,
        "claim",
        order.id,
        order.version,
        ClaimInput("TXN-A1", 500000, clock.now(), "receipt", "a" * 64),
    )
    held = payments.get_order(actor, order.id)
    jobs = JobService(
        repo,
        clock=clock,
        handlers={JobKind.INVESTIGATE_CLAIM: ReconcileClaimHandler(payments)},
    )
    return jobs, payments, repo, actor, held.id, held.version


def test_override_is_atomic_audited_replayed_and_does_not_verify() -> None:
    jobs, payments, repo, owner, oid, version = setup()
    before = payments.get_order(owner, oid)
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(
            pool.map(
                lambda _: jobs.request_payment_override(
                    owner,
                    "override",
                    oid,
                    version,
                    "Please reconsider matching records",
                ),
                range(16),
            )
        )
    assert len({result.id for result in results}) == 1
    with repo.transaction("seller") as data:
        assert len(data.approvals) == 1 and data.queue_size == 1
        approval = next(iter(data.approvals.values()))
        assert (
            approval.kind == "override"
            and approval.reason == "Please reconsider matching records"
        )
        assert (
            sum(event.action == "payment.override_requested" for event in data.audit)
            == 1
        )
        assert not data.allocations
    assert payments.get_order(owner, oid) == before
    done = jobs.run_once(owner, results[0].id, "worker")
    assert done is not None and done.status == JobStatus.WAITING_HUMAN
    assert payments.get_order(owner, oid).payment_status == PaymentStatus.UNVERIFIED


@pytest.mark.parametrize("reason", ["", "   ", "x" * 1001])
def test_reason_is_required_and_bounded(reason: str) -> None:
    jobs, _, repo, owner, oid, version = setup()
    with pytest.raises(DomainError) as error:
        jobs.request_payment_override(owner, "override", oid, version, reason)
    assert error.value.status == 422
    with repo.transaction("seller") as data:
        assert not data.approvals and not data.outbox


def test_override_rejects_staff_forged_owner_and_wrong_tenant() -> None:
    jobs, _, repo, _, oid, version = setup()
    for actor in (
        Actor("staff", "seller", Role.STAFF),
        Actor("staff", "seller", Role.OWNER),
        Actor("owner", "other", Role.OWNER),
    ):
        with pytest.raises(DomainError) as error:
            jobs.request_payment_override(
                actor, "override", oid, version, "Review records"
            )
        assert error.value.status in (403, 404)
    with repo.transaction("seller") as data:
        assert not data.approvals and not data.outbox


def test_override_stale_version_key_conflict_and_capacity_roll_back() -> None:
    jobs, _, repo, owner, oid, version = setup()
    with pytest.raises(DomainError):
        jobs.request_payment_override(
            owner, "stale", oid, version - 1, "Review records"
        )
    jobs.request_payment_override(owner, "same", oid, version, "Review records")
    with pytest.raises(DomainError) as conflict:
        jobs.request_payment_override(owner, "same", oid, version, "Different reason")
    assert conflict.value.code == "idempotency_conflict"
    with repo.transaction("seller") as data:
        data.queue_size = 10
        before_audit, before_replays = data.audit, dict(data.idempotency)
    with pytest.raises(DomainError) as full:
        jobs.request_payment_override(owner, "full", oid, version, "Review records")
    assert full.value.status == 429
    with repo.transaction("seller") as data:
        assert len(data.approvals) == 1 and len(data.outbox) == 1
        assert data.audit == before_audit and data.idempotency == before_replays


def test_only_current_held_prepaid_claim_can_be_reconsidered() -> None:
    jobs, payments, repo, owner, oid, version = setup()
    with repo.transaction("seller") as data:
        claim = next(iter(data.payment_claims.values()))
        data.payment_claims[claim.id] = replace(
            claim, evidence_version=claim.evidence_version + 1
        )
    with pytest.raises(DomainError):
        jobs.request_payment_override(owner, "missing", oid, version, "Review records")
    with repo.transaction("seller") as data:
        data.payment_claims[claim.id] = claim
    product = payments.list_products(owner)[0]
    cod = payments.confirm_order(
        owner, "cod", "customer", [(product.id, 1)], PaymentMode.COD
    )
    with pytest.raises(DomainError):
        jobs.request_payment_override(
            owner, "cod-override", cod.id, cod.version, "Review records"
        )
    with repo.transaction("seller") as data:
        data.orders[oid] = replace(
            data.orders[oid],
            status=OrderStatus.APPROVED,
            payment_status=PaymentStatus.VERIFIED,
        )
    with pytest.raises(DomainError):
        jobs.request_payment_override(owner, "approved", oid, version, "Review records")


def test_override_approval_is_never_a_dispatch_approval() -> None:
    jobs, payments, repo, owner, oid, version = setup()
    jobs.request_payment_override(owner, "override", oid, version, "Review records")
    with repo.transaction("seller") as data:
        approval = next(iter(data.approvals.values()))
    assert repo.run("seller", lambda uow: uow.find_approval(oid, version)) is None
    assert decode(Approval, encode(approval)) == approval
    product = payments.list_products(owner)[0]
    cod = payments.confirm_order(
        owner, "cod", "customer", [(product.id, 1)], PaymentMode.COD
    )
    approved = replace(cod, status=OrderStatus.APPROVED)
    forged = replace(
        approval,
        order_id=cod.id,
        order_version=approved.version,
        evidence_version=approved.evidence_version,
    )
    assert not can_dispatch(
        approved,
        forged,
        TenantData(orders={cod.id: approved}, approvals={forged.id: forged}),
    )


def test_background_jobs_cannot_create_human_approvals() -> None:
    jobs, payments, repo, owner, oid, version = setup()
    token = current_fence.set(JobFence("seller", "job", "lease"))
    try:
        with pytest.raises(DomainError) as override:
            jobs.request_payment_override(
                owner, "override", oid, version, "Review records"
            )
        assert override.value.code == "human_required"
        with pytest.raises(DomainError) as dispatch:
            payments.approve_dispatch(owner, "approval", oid, version)
        assert dispatch.value.code == "human_required"
    finally:
        current_fence.reset(token)
    with repo.transaction("seller") as data:
        assert not data.approvals and not data.outbox


def test_approval_legacy_storage_and_immutable_records() -> None:
    dispatch = Approval("approval", "order", "owner", 1, 2, Clock().now())
    legacy = encode(dispatch)
    legacy.pop("kind")
    legacy.pop("reason")
    assert decode(Approval, legacy) == dispatch
    for values in (
        {"kind": "override"},
        {"kind": "unknown"},
        {"reason": "Unexpected reason"},
    ):
        with pytest.raises(DomainError) as error:
            decode(Approval, encode(dispatch) | values)
        assert error.value.status == 503
    repo = MemoryRepository()
    repo.run("seller", lambda uow: uow.put_approval(dispatch))
    with pytest.raises(DomainError):
        repo.run(
            "seller",
            lambda uow: uow.put_approval(replace(dispatch, approver_uid="other")),
        )
    with repo.transaction("seller") as data:
        assert data.approvals[dispatch.id] == dispatch
