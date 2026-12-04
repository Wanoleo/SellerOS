"""Internal payment services. No caller can supply a verification status."""

from collections.abc import Callable
from dataclasses import replace
from datetime import datetime, timedelta

from api.domain.backend import BusinessSettings
from api.domain.evidence import object_key
from api.domain.jobs import JobKind
from api.domain.models import (
    Actor,
    Allocation,
    Approval,
    DomainError,
    Order,
    OrderStatus,
    PaymentMode,
    PaymentStatus,
    TenantData,
    identifier,
    integer,
)
from api.domain.payments import (
    ClaimInput,
    DeterministicReconciler,
    PaymentClaim,
    ReconciliationContext,
    ReconciliationDecision,
    sender_eligible,
)
from api.domain.state import allocation_invariant
from api.interfaces import Clock, IdGenerator
from api.repo.base import Repository, UnitOfWork
from api.services.commerce import CommerceService
from api.services.execution import current_fence
from api.services.findings import stage_findings
from api.services.graph_events import record_claim_graph, record_reconciliation_graph
from api.services.statement_csv import reference_digest

CLOSED = {OrderStatus.CANCELLED, OrderStatus.EXPIRED}
SHIPPED = {OrderStatus.DISPATCHED, OrderStatus.DELIVERED}
CLAIMABLE = {
    OrderStatus.CONFIRMED,
    OrderStatus.HELD,
    OrderStatus.READY_FOR_APPROVAL,
    OrderStatus.APPROVED,
}


class PaymentService(CommerceService):
    def __init__(
        self,
        repo: Repository,
        clock: Clock | None = None,
        ids: IdGenerator | None = None,
        *,
        demo_enabled: bool = False,
        simulation_sellers: frozenset[str] = frozenset(),
        reference_key: bytes | None = None,
        reconciler: DeterministicReconciler | None = None,
        max_time_delta: timedelta = timedelta(hours=24),
        claim_scheduler: Callable[[UnitOfWork, Actor, PaymentClaim], None]
        | None = None,
    ) -> None:
        super().__init__(
            repo,
            clock,
            ids,
            demo_enabled=demo_enabled,
            reference_key=reference_key,
            simulation_sellers=simulation_sellers,
        )
        if not timedelta(0) < max_time_delta <= timedelta(hours=24):
            raise ValueError(
                "Matching time bound must be positive and at most 24 hours"
            )
        self.reconciler, self.max_time_delta = reconciler, max_time_delta
        self.claim_scheduler = claim_scheduler

    def _resolution_winner(
        self,
        context: ReconciliationContext,
        orders: dict[str, Order],
        decision: ReconciliationDecision,
        time_bound: timedelta | None = None,
    ) -> str | None:
        if "R9" not in decision.rule_codes:
            return None
        return self._unique_sender_candidate(context, orders, time_bound)

    def _unique_sender_candidate(
        self,
        context: ReconciliationContext,
        orders: dict[str, Order],
        time_bound: timedelta | None = None,
    ) -> str | None:
        row = context.row
        if row is None or row.sender_last4 is None:
            return None
        if any(
            c.reference_digest != row.reference_digest for c in context.related_claims
        ):
            return None
        eligible = [
            c.id
            for c in context.related_claims
            if c.sender_last4 == row.sender_last4
            and sender_eligible(c)
            and not c.advisory_hold
            and c.amount_paisa == row.amount_paisa == orders[c.order_id].total_paisa
            and abs(c.ts - row.ts) <= (time_bound or self.max_time_delta)
        ]
        return eligible[0] if len(eligible) == 1 else None

    def _related(
        self, uow: UnitOfWork, reference: str, sha: str, evidence_id: str | None = None
    ) -> tuple[tuple[PaymentClaim, ...], dict[str, Order]]:
        claims = {
            c.id: c
            for c in uow.claims_for_reference(reference) + uow.claims_for_evidence(sha)
        }
        receipt = uow.get_evidence(evidence_id) if evidence_id is not None else None
        if receipt is not None and receipt.status == "ready":
            uow.touch_payment_lock("perceptual_receipts")
            policy = uow.get_business_settings() or BusinessSettings()
            for candidate in uow.list_evidence_candidates():
                if (
                    candidate.status == "ready"
                    and candidate.id != receipt.id
                    and (int(candidate.dhash, 16) ^ int(receipt.dhash, 16)).bit_count()
                    <= policy.phash_distance
                ):
                    claims.update(
                        (claim.id, claim)
                        for claim in uow.claims_for_evidence(candidate.sha256)
                    )
        orders: dict[str, Order] = {}
        active = []
        for claim in claims.values():
            order = orders.get(claim.order_id)
            if order is None:
                order = self._order(uow, claim.order_id)
                orders[order.id] = order
            if (
                order.status not in CLOSED
                and order.evidence_version == claim.evidence_version
            ):
                active.append(claim)
        return tuple(active), orders

    def _hold(
        self, uow: UnitOfWork, actor: Actor, order: Order, status: PaymentStatus
    ) -> Order:
        if order.status in SHIPPED:
            self._audit(uow, actor, "payment.incident", order.id)
            return order
        if order.status not in CLAIMABLE:
            raise DomainError(
                "invalid_state", "Order cannot accept payment investigation"
            )
        if order.status == OrderStatus.HELD and order.payment_status == status:
            return order
        held = replace(
            order,
            status=OrderStatus.HELD,
            payment_status=status,
            version=order.version + 1,
        )
        uow.put_order(held)
        self._audit(uow, actor, "payment.held", order.id)
        return held

    def record_claim(
        self,
        actor: Actor,
        key: str,
        oid: str,
        expected_version: int,
        data: ClaimInput,
        *,
        require_stored_evidence: bool = False,
        submission_id: str | None = None,
        observations_sealed: str | None = None,
        _review: tuple[str, int, str] | None = None,
    ) -> PaymentClaim:
        """For trusted ingestion adapters after validating the evidence reference.

        Receipt fields remain untrusted data. This method only records/holds; it
        cannot verify. No REST or model tool is exposed until ingestion is reviewed.
        """
        if self.reference_key is None:
            raise DomainError(
                "reference_key_required",
                "Reference-matching key is not configured",
                503,
            )
        reference = reference_digest(
            actor.seller_id, data.reference, self.reference_key
        )
        if _review is not None:
            self.require_human()
        if observations_sealed is not None and submission_id is None:
            raise DomainError(
                "invalid_submission", "Receipt observations require a submission", 422
            )

        def change(uow: UnitOfWork) -> PaymentClaim:
            metadata_hold = False
            if observations_sealed is not None:
                fence = current_fence.get()
                extraction = uow.get_job(fence.job_id) if fence is not None else None
                if (
                    extraction is None
                    or extraction.kind != JobKind.EXTRACT_RECEIPT
                    or extraction.target_id != submission_id
                    or extraction.requested_by != actor.uid
                ):
                    raise DomainError(
                        "job_required", "Bound receipt extraction required", 403
                    )

            def bind(claim: PaymentClaim) -> PaymentClaim:
                if submission_id is not None:
                    submission = uow.get_receipt_submission(identifier(submission_id))
                    if (
                        submission is None
                        or submission.claim_id is not None
                        or (
                            submission.order_id,
                            submission.evidence_id,
                            submission.expected_order_version,
                        )
                        != (oid, data.evidence_id, expected_version)
                    ):
                        raise DomainError(
                            "invalid_submission", "Receipt target changed", 409
                        )
                    uow.put_receipt_submission(
                        replace(
                            submission,
                            claim_id=claim.id,
                            version=2,
                            observations_sealed=observations_sealed,
                        )
                    )
                return claim

            if require_stored_evidence:
                stored = uow.get_evidence(data.evidence_id)
                if (
                    stored is None
                    or stored.status != "ready"
                    or stored.sha256 != data.evidence_sha256
                    or stored.file_ref != object_key(actor.seller_id, data.evidence_id)
                ):
                    raise DomainError(
                        "invalid_evidence", "Ready seller-scoped receipt required", 422
                    )
                metadata_hold = stored.metadata_anomaly
            order = self._order(uow, oid, expected_version)
            if _review is not None:
                original = uow.get_claim(_review[0])
                if original is None or original.order_id != oid:
                    raise DomainError("not_found", "Payment claim not found", 404)
                if (
                    original.version != _review[1]
                    or original.evidence_version != order.evidence_version
                ):
                    raise DomainError("stale_version", "Payment evidence changed", 409)
                if (
                    order.status != OrderStatus.HELD
                    or not original.advisory_hold
                    or original.sender_source != "model"
                    or original.status == PaymentStatus.REJECTED
                ):
                    raise DomainError(
                        "invalid_state", "A held flagged extraction is required", 409
                    )
                if (
                    (original.evidence_id, original.evidence_sha256)
                    != (data.evidence_id, data.evidence_sha256)
                    or data.sender_source != "human"
                    or data.advisory_hold
                ):
                    raise DomainError(
                        "invalid_review",
                        "Reviewed evidence must match the extraction",
                        422,
                    )
                if uow.allocations_for_order(oid):
                    raise DomainError(
                        "allocation_review_required",
                        "Allocated payments require separate review",
                        409,
                    )
            if (
                order.status not in CLAIMABLE
                or order.payment_mode != PaymentMode.PREPAID
            ):
                raise DomainError("invalid_state", "Order cannot accept payment claims")
            uow.touch_payment_lock("ref_" + reference)
            uow.touch_payment_lock("sha_" + data.evidence_sha256)
            related, orders = self._related(
                uow, reference, data.evidence_sha256, data.evidence_id
            )
            for old in related:
                if (
                    _review is None
                    and old.order_id == oid
                    and (
                        old.reference_digest,
                        old.amount_paisa,
                        old.ts,
                        old.evidence_id,
                        old.evidence_sha256,
                        old.sender_last4,
                        old.advisory_hold,
                        old.sender_confidence_bps,
                        old.sender_source,
                    )
                    == (
                        reference,
                        data.amount_paisa,
                        data.ts,
                        data.evidence_id,
                        data.evidence_sha256,
                        data.sender_last4,
                        data.advisory_hold,
                        data.sender_confidence_bps,
                        data.sender_source,
                    )
                ):
                    return bind(old)
            duplicates = tuple(c for c in related if c.order_id != oid)
            status = PaymentStatus.CONFLICT if duplicates else PaymentStatus.CLAIMED
            claim = PaymentClaim(
                self.ids.new_id(),
                oid,
                reference,
                data.amount_paisa,
                data.ts,
                data.evidence_id,
                data.evidence_sha256,
                data.sender_last4,
                data.advisory_hold or metadata_hold,
                order.evidence_version + 1,
                status,
                sender_confidence_bps=data.sender_confidence_bps,
                sender_source=data.sender_source,
                reviewed_from=_review[0] if _review else None,
                reviewed_by=actor.uid if _review else None,
            )
            if uow.get_claim(claim.id) is not None:
                raise DomainError(
                    "id_collision", "Generated claim identifier already exists"
                )
            # Invalidate approval in the same commit that introduces the evidence.
            uow.put_order(
                replace(
                    order,
                    status=OrderStatus.HELD,
                    payment_status=status,
                    evidence_version=claim.evidence_version,
                    version=order.version + 1,
                    reservation_expires_at=None,
                )
            )
            for other_id in {c.order_id for c in duplicates}:
                self._hold(uow, actor, orders[other_id], PaymentStatus.CONFLICT)
            for old in duplicates:
                if old.status != PaymentStatus.CONFLICT:
                    uow.put_claim(
                        replace(
                            old, status=PaymentStatus.CONFLICT, version=old.version + 1
                        )
                    )
            uow.put_claim(claim)
            record_claim_graph(uow, claim, duplicates, self.clock.now())
            if _review is not None:
                uow.put_approval(
                    Approval(
                        self.ids.new_id(),
                        oid,
                        actor.uid,
                        claim.evidence_version,
                        order.version + 1,
                        self.clock.now(),
                        kind="override",
                        reason=_review[2],
                    )
                )
                self._audit(uow, actor, "payment.claim_reviewed", oid)
            self._audit(uow, actor, "payment.claimed", oid)
            if self.claim_scheduler is not None:
                self.claim_scheduler(uow, actor, claim)
            return bind(claim)

        payload = [
            oid,
            expected_version,
            reference,
            data.amount_paisa,
            data.ts.isoformat(),
            data.evidence_id,
            data.evidence_sha256,
            data.sender_last4,
            data.advisory_hold,
        ]
        if data.sender_confidence_bps is not None or data.sender_source != "reported":
            payload += [data.sender_confidence_bps, data.sender_source]
        if submission_id is not None:
            payload.append(submission_id)
        if _review is not None:
            payload.extend(_review)
        return self._mutate(
            actor,
            key,
            "payments.review" if _review else "payments.record",
            payload,
            change,
            owner_only=_review is not None,
        )

    def review_claim(
        self,
        actor: Actor,
        key: str,
        claim_id: str,
        *,
        expected_version: int,
        expected_order_version: int,
        reason: str,
        reference: str,
        amount_paisa: int,
        timestamp: datetime,
        sender_last4: str | None = None,
    ) -> PaymentClaim:
        """Owner attestation creates a new claim; never verifies or edits extraction."""
        self.require_human()
        identifier(claim_id)
        integer(expected_version, minimum=1)
        integer(expected_order_version, minimum=1)
        if not isinstance(reason, str) or not reason.strip() or len(reason) > 1000:
            raise DomainError(
                "invalid_reason",
                "A review reason of at most 1000 characters is required",
                422,
            )
        original = self._read(actor, lambda u: u.get_claim(claim_id))
        if original is None:
            raise DomainError("not_found", "Payment claim not found", 404)
        data = ClaimInput(
            reference,
            amount_paisa,
            timestamp,
            original.evidence_id,
            original.evidence_sha256,
            sender_last4,
            False,
            None,
            "human",
        )
        return self.record_claim(
            actor,
            key,
            original.order_id,
            expected_order_version,
            data,
            require_stored_evidence=True,
            _review=(claim_id, expected_version, reason.strip()),
        )

    def reconcile_claim(
        self, actor: Actor, key: str, claim_id: str, expected_version: int
    ) -> Order:
        if self.reconciler is None:
            raise DomainError(
                "reconciler_required",
                "Deterministic reconciliation is not configured",
                503,
            )
        engine = self.reconciler
        identifier(claim_id)
        integer(expected_version, minimum=1)

        def change(uow: UnitOfWork) -> Order:
            claim = uow.get_claim(claim_id)
            if claim is None:
                raise DomainError("not_found", "Payment claim not found", 404)
            if claim.version != expected_version:
                raise DomainError("stale_version", "Payment claim changed")
            order = self._order(uow, claim.order_id)
            if order.evidence_version != claim.evidence_version:
                raise DomainError(
                    "stale_evidence", "A newer payment claim requires investigation"
                )
            if (
                order.status not in CLAIMABLE
                or order.payment_mode != PaymentMode.PREPAID
            ):
                raise DomainError("invalid_state", "Order cannot be reconciled")
            if claim.status == PaymentStatus.REJECTED:
                return order
            uow.touch_payment_lock("ref_" + claim.reference_digest)
            uow.touch_payment_lock("sha_" + claim.evidence_sha256)
            related, orders = self._related(
                uow, claim.reference_digest, claim.evidence_sha256, claim.evidence_id
            )
            row = uow.get_statement_row(claim.reference_digest)
            source = (
                uow.get_statement_import(row.source_import_id)
                if row is not None
                else None
            )
            row_allocations = uow.allocations_for_row(row.id) if row is not None else []
            order_allocations = uow.allocations_for_order(order.id)
            policy = uow.get_business_settings() or BusinessSettings()
            time_bound = min(
                self.max_time_delta, timedelta(seconds=policy.match_window_seconds)
            )
            context = ReconciliationContext(
                order, claim, row, related, tuple(row_allocations)
            )
            from api.services.reconciliation import RuleReconciler

            decision = (
                RuleReconciler(time_bound).evaluate(context)
                if isinstance(engine, RuleReconciler)
                else engine.evaluate(context)
            )
            if not isinstance(decision, ReconciliationDecision):
                raise DomainError(
                    "invalid_decision",
                    "Structured deterministic decision required",
                    503,
                )
            outcome = decision.status
            duplicates = tuple(c for c in related if c.order_id != order.id)
            winner = (
                self._resolution_winner(context, orders, decision, time_bound)
                if source is not None and source.status == "confirmed"
                else None
            )
            # Independent hard gates: even a faulty injected reconciler cannot
            # overallocate, ignore duplicate evidence or trust a screenshot alone.
            if duplicates and winner != claim.id:
                outcome = PaymentStatus.CONFLICT
            elif row is None or source is None or source.status != "confirmed":
                outcome = PaymentStatus.UNVERIFIED
            elif (
                row.amount_paisa != claim.amount_paisa
                or claim.amount_paisa != order.total_paisa
                or row.sender_last4 is not None
                and claim.sender_last4 is not None
                and row.sender_last4 != claim.sender_last4
            ):
                outcome = PaymentStatus.CONFLICT
            elif claim.advisory_hold or abs(row.ts - claim.ts) > time_bound:
                outcome = PaymentStatus.UNVERIFIED
            elif (
                len(row_allocations) > 1
                or len(order_allocations) > 1
                or any(
                    a.order_id != order.id
                    or a.statement_row_id != row.id
                    or a.amount_paisa != order.total_paisa
                    for a in row_allocations + order_allocations
                )
            ):
                outcome = PaymentStatus.CONFLICT

            # A resolved winner is preserved when a losing claim is re-investigated.
            preserved = winner
            if (
                preserved is None
                and outcome != PaymentStatus.VERIFIED
                and row is not None
                and source is not None
                and source.status == "confirmed"
            ):
                candidate = self._unique_sender_candidate(context, orders, time_bound)
                supported = next((c for c in duplicates if c.id == candidate), None)
                if supported is not None:
                    existing_order = orders[supported.order_id]
                    existing_allocations = uow.allocations_for_order(existing_order.id)
                    if (
                        supported.status == PaymentStatus.VERIFIED
                        and existing_order.payment_status == PaymentStatus.VERIFIED
                        and len(row_allocations) == 1
                        and existing_allocations == row_allocations
                        and row_allocations[0].order_id == existing_order.id
                        and row_allocations[0].statement_row_id == row.id
                        and row_allocations[0].amount_paisa
                        == existing_order.total_paisa
                        == row.amount_paisa
                    ):
                        # This never verifies a claim or adds an allocation. The original
                        # R9 gate above still controls every new verification.
                        preserved = supported.id
            losing_duplicates = tuple(c for c in duplicates if c.id != preserved)
            for other_id in {c.order_id for c in losing_duplicates}:
                self._hold(uow, actor, orders[other_id], PaymentStatus.CONFLICT)
            for other in losing_duplicates:
                if other.status != PaymentStatus.CONFLICT:
                    uow.put_claim(
                        replace(
                            other,
                            status=PaymentStatus.CONFLICT,
                            version=other.version + 1,
                        )
                    )

            if outcome != PaymentStatus.VERIFIED:
                held = self._hold(uow, actor, order, outcome)
                if claim.status != outcome:
                    uow.put_claim(
                        replace(claim, status=outcome, version=claim.version + 1)
                    )
                record_reconciliation_graph(
                    uow,
                    claim,
                    row
                    if source is not None and source.status == "confirmed"
                    else None,
                    outcome,
                    self.clock.now(),
                )
                if stage_findings(
                    uow,
                    self.clock,
                    claim,
                    decision,
                    outcome,
                    related,
                    row.version if row is not None else None,
                ):
                    self._audit(uow, actor, "payment.investigated", claim.id)
                return held

            assert row is not None
            if (
                row_allocations
                and order.payment_status == PaymentStatus.VERIFIED
                and claim.status == PaymentStatus.VERIFIED
            ):
                return order
            allocation = Allocation(row.id, row.id, order.id, order.total_paisa)
            paid = replace(
                order,
                payment_status=PaymentStatus.VERIFIED,
                status=OrderStatus.READY_FOR_APPROVAL,
                version=order.version + 1,
            )
            projection = TenantData(
                orders={paid.id: paid},
                allocations={allocation.id: allocation},
                statement_amounts={row.id: row.amount_paisa},
            )
            if not allocation_invariant(projection):
                raise DomainError("allocation_conflict", "Allocation invariants failed")
            if not row_allocations:
                uow.touch_statement_row(row)
                uow.put_allocation(allocation)
            uow.put_order(paid)
            uow.put_claim(
                replace(claim, status=PaymentStatus.VERIFIED, version=claim.version + 1)
            )
            record_reconciliation_graph(
                uow, claim, row, PaymentStatus.VERIFIED, self.clock.now()
            )
            self._audit(uow, actor, "payment.verified", order.id)
            if stage_findings(
                uow, self.clock, claim, decision, outcome, related, row.version
            ):
                self._audit(uow, actor, "payment.investigated", claim.id)
            return paid

        return self._mutate(
            actor, key, "payments.reconcile:" + claim_id, [expected_version], change
        )
