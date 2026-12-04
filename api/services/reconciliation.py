"""Pure R1-R9 decisions. No model SDK, storage or side effects."""

from datetime import timedelta

from api.domain.models import PaymentStatus
from api.domain.payments import (
    ReconciliationContext,
    ReconciliationDecision,
    sender_eligible,
)

RULE_TEXT = {
    "R1": "Claim reference, exact amount and timestamp match a merchant record with available balance.",
    "R2": "Claim amount differs from the merchant record or order total.",
    "R3": "No confirmed merchant record is available for this reference.",
    "R4": "Another active order claims the same transaction reference.",
    "R5": "The merchant record has already been allocated or cannot cover this order.",
    "R6": "Timestamp or advisory evidence needs human review.",
    "R7": "Claimed sender details contradict the merchant record.",
    "R8": "Another order reported the same or a similar receipt image.",
    "R9": "Exactly one claim has matching sender evidence; other claims remain held.",
}


class RuleReconciler:
    def __init__(self, window: timedelta = timedelta(hours=24)) -> None:
        self.window = window

    def evaluate(self, context: ReconciliationContext) -> ReconciliationDecision:
        claim, row, order = context.claim, context.row, context.order
        others = [c for c in context.related_claims if c.order_id != order.id]
        codes: list[str] = []
        same_ref = any(c.reference_digest == claim.reference_digest for c in others)
        same_sha = any(c.evidence_sha256 == claim.evidence_sha256 for c in others)
        if same_ref:
            codes.append("R4")
        if same_sha:
            codes.append("R8")
        if row is None:
            return ReconciliationDecision(
                PaymentStatus.CONFLICT if others else PaymentStatus.UNVERIFIED,
                tuple(codes + ["R3"]),
            )
        mismatch = (
            claim.amount_paisa != row.amount_paisa
            or claim.amount_paisa != order.total_paisa
        )
        used = (
            any(a.order_id != order.id for a in context.allocations)
            or sum(a.amount_paisa for a in context.allocations) > row.amount_paisa
        )
        sender = (
            row.sender_last4 is not None
            and claim.sender_last4 is not None
            and row.sender_last4 != claim.sender_last4
        )
        advisory = claim.advisory_hold or abs(claim.ts - row.ts) > self.window
        if mismatch:
            codes.append("R2")
        if used:
            codes.append("R5")
        if sender:
            codes.append("R7")
        if advisory:
            codes.append("R6")
        if mismatch or used or sender:
            return ReconciliationDecision(PaymentStatus.CONFLICT, tuple(codes))
        if advisory:
            return ReconciliationDecision(
                PaymentStatus.CONFLICT if others else PaymentStatus.UNVERIFIED,
                tuple(codes),
            )
        if others:
            eligible = [
                c
                for c in context.related_claims
                if row.sender_last4 is not None
                and sender_eligible(c)
                and c.sender_last4 == row.sender_last4
                and not c.advisory_hold
                and c.amount_paisa == row.amount_paisa
                and abs(c.ts - row.ts) <= self.window
            ]
            # Cross-reference image collisions cannot be resolved by this row.
            if (
                any(c.reference_digest != row.reference_digest for c in others)
                or len(eligible) != 1
                or eligible[0].id != claim.id
            ):
                return ReconciliationDecision(
                    PaymentStatus.CONFLICT, tuple(codes or ["R8"])
                )
            codes.append("R9")
        return ReconciliationDecision(PaymentStatus.VERIFIED, ("R1", *codes))
