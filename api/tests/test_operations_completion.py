from dataclasses import replace
from datetime import UTC, date, datetime

import pytest

from api.domain.backend import BusinessSettings
from api.domain.models import (
    Actor,
    DomainError,
    OrderStatus,
    PaymentMode,
    PaymentStatus,
    Role,
)
from api.services.insights import InsightService
from api.services.jobs import JobService
from api.services.operations import OperationsService
from api.services.reconciliation import RuleReconciler
from api.services.statement_csv import ParsedRow
from api.tests.test_payments import CSV, KEY, TIME, evidence, setup


def test_sms_proposal_has_no_financial_effect_until_human_confirmation() -> None:
    payments, repo, owner, pid = setup()
    payments.reconciler = RuleReconciler()
    ops = OperationsService(repo, reference_key=KEY)
    proposal = ops.propose_statement(
        owner, "sms", (ParsedRow("TXN-A1", 500000, TIME, "1234"),)
    )
    assert (
        ops.propose_statement(
            owner, "sms", (ParsedRow("TXN-A1", 500000, TIME, "1234"),)
        )
        == proposal
    )
    order = payments.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = payments.record_claim(owner, "c", order.id, order.version, evidence())
    held = payments.reconcile_claim(owner, "r", claim.id, claim.version)
    assert held.payment_status == PaymentStatus.UNVERIFIED
    with repo.transaction("seller") as state:
        assert not state.statement_rows and not state.allocations
    record = ops.confirm_statement(owner, "confirm", proposal.id, proposal.version)
    assert record.source == "sms" and record.imported_rows == 1
    assert (
        ops.confirm_statement(owner, "confirm", proposal.id, proposal.version) == record
    )
    with repo.transaction("seller") as state:
        current = state.payment_claims[claim.id]
    assert (
        payments.reconcile_claim(
            owner, "again", current.id, current.version
        ).payment_status
        == PaymentStatus.VERIFIED
    )


def test_settings_discount_floor_and_stale_owner_updates() -> None:
    payments, repo, owner, pid = setup()
    ops = OperationsService(repo)
    repo.seed_member("seller", "staff", Role.STAFF)
    staff = Actor("staff", "seller", Role.STAFF)
    with pytest.raises(DomainError) as forbidden:
        ops.update_settings(
            staff, "settings", 1, BusinessSettings(max_discount_bps=500)
        )
    assert forbidden.value.status == 403
    updated = ops.update_settings(
        owner, "settings", 1, BusinessSettings(max_discount_bps=1000)
    )
    assert updated.version == 2
    with pytest.raises(DomainError):
        ops.update_settings(owner, "stale", 1, BusinessSettings())
    with pytest.raises(DomainError) as floor:
        payments.confirm_order(
            owner, "floor", "customer", [(pid, 1)], PaymentMode.COD, discount_bps=1000
        )
    assert floor.value.code == "price_floor"
    order = payments.confirm_order(
        owner, "quote", "customer", [(pid, 1)], PaymentMode.COD, discount_bps=500
    )
    assert order.total_paisa == 475000


def test_drafts_require_current_evidence_human_approval_and_demo_flag() -> None:
    payments, repo, owner, pid = setup()
    payments.reconciler = RuleReconciler()
    ops = OperationsService(repo, demo_enabled=True)
    ops.update_settings(owner, "language", 1, BusinessSettings(language="ur"))
    order = payments.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = payments.record_claim(owner, "c", order.id, order.version, evidence())
    held = payments.reconcile_claim(owner, "r", claim.id, claim.version)
    draft = ops.list_drafts(owner)[0]
    assert draft.language == "ur" and draft.status == "pending"
    sent = ops.approve_draft(owner, "approve", draft.id, draft.version)
    assert sent.status == "sent" and sent.simulated and sent.approver_uid == owner.uid
    assert ops.approve_draft(owner, "approve", draft.id, draft.version) == sent
    payments.invalidate_evidence(owner, "invalidate", order.id, held.version)
    with pytest.raises(DomainError):
        ops.approve_draft(owner, "stale", draft.id, sent.version)


def test_fulfillment_metrics_and_cost_snapshots_are_deterministic() -> None:
    payments, repo, owner, _ = setup()
    product = payments.create_product(
        owner, "cost", "Costed box", 500000, 470000, 10, unit_cost_paisa=350000
    )
    order = payments.confirm_order(
        owner, "o", "customer", [(product.id, 2)], PaymentMode.COD
    )
    approved = payments.approve_dispatch(owner, "a", order.id, order.version)
    dispatched = payments.dispatch_simulated(owner, "d", order.id, approved.version)
    ops, bi = OperationsService(repo, demo_enabled=True), InsightService(repo)
    assert ops.get_shipment(owner, order.id)["simulated"] is True
    delivered = ops.mark_delivered(owner, "deliver", order.id, dispatched.version)
    assert delivered.status == OrderStatus.DELIVERED
    summary = bi.metrics(owner)
    assert summary["fulfilled_revenue_paisa"] == 1000000
    assert summary["profit_paisa"] == 300000
    assert summary["best_sellers"][0]["quantity"] == 2
    payments.update_product(
        owner,
        "cost-change",
        product.id,
        payments.get_product(owner, product.id).version,
        "Costed box",
        600000,
        470000,
        8,
        unit_cost_paisa=400000,
    )
    assert bi.metrics(owner)["profit_paisa"] == 300000
    assert [o.id for o in bi.customer_history(owner, "customer")] == [order.id]
    assert bi.customer_history(owner, "other") == []


def test_report_uses_pkt_boundaries_and_explicit_missing_cost() -> None:
    payments, repo, owner, pid = setup()
    order = payments.confirm_order(owner, "o", "customer", [(pid, 1)], PaymentMode.COD)
    with repo.transaction("seller") as state:
        state.orders[order.id] = replace(
            order, confirmed_at=datetime(2026, 12, 1, 20, tzinfo=UTC)
        )
    bi = InsightService(repo)
    assert bi.metrics(owner, date(2026, 12, 1))["order_count"] == 0
    assert bi.metrics(owner, date(2026, 12, 2))["order_count"] == 1
    approved = payments.approve_dispatch(owner, "a", order.id, order.version)
    payments.dispatch_simulated(owner, "d", order.id, approved.version)
    assert bi.metrics(owner)["profit_paisa"] is None


def test_activity_sequence_cannot_lose_later_random_audit_ids() -> None:
    payments, repo, owner, pid = setup()
    ops = OperationsService(repo)
    initial = ops.activity(owner)
    cursor = initial[-1].sequence
    payments.confirm_order(owner, "o", "customer", [(pid, 1)], PaymentMode.COD)
    recent = ops.activity(owner, cursor)
    assert len(recent) == 1 and recent[0].action == "order.confirmed"
    assert recent[0].sequence > cursor
    assert ops.activity(owner, recent[0].sequence) == []
    with pytest.raises(DomainError):
        ops.activity(Actor(owner.uid, "other", Role.OWNER))


def test_new_merchant_row_atomically_schedules_reinvestigation() -> None:
    payments, repo, owner, pid = setup()
    jobs = JobService(repo)
    payments.statement_scheduler = jobs.stage_statement_event
    order = payments.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    claim = payments.record_claim(owner, "c", order.id, order.version, evidence())
    payments.import_statement_csv(owner, "csv", CSV)
    queued = jobs.due_jobs(owner)
    assert len(queued) == 1 and queued[0].target_id == claim.id
    assert payments.import_statement_csv(owner, "csv", CSV).imported_rows == 1
    assert jobs.due_jobs(owner) == queued
