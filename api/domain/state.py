from api.domain.models import (
    Approval,
    DomainError,
    Order,
    PaymentMode,
    TenantData,
)
from api.domain.models import (
    OrderStatus as O,
)
from api.domain.models import (
    PaymentStatus as P,
)

ORDER_TRANSITIONS: dict[O, frozenset[O]] = {
    O.DRAFT: frozenset({O.CONFIRMED, O.CANCELLED, O.EXPIRED}),
    O.CONFIRMED: frozenset({O.HELD, O.READY_FOR_APPROVAL, O.CANCELLED, O.EXPIRED}),
    O.HELD: frozenset({O.READY_FOR_APPROVAL, O.CANCELLED, O.EXPIRED}),
    O.READY_FOR_APPROVAL: frozenset({O.APPROVED, O.HELD}),
    O.APPROVED: frozenset({O.DISPATCHED, O.HELD}),
    O.DISPATCHED: frozenset({O.DELIVERED}),
    O.DELIVERED: frozenset(),
    O.CANCELLED: frozenset(),
    O.EXPIRED: frozenset(),
}
PAYMENT_TRANSITIONS: dict[P, frozenset[P]] = {
    P.NOT_REQUIRED: frozenset(),
    P.AWAITING: frozenset({P.CLAIMED}),
    P.CLAIMED: frozenset({P.VERIFIED, P.UNVERIFIED, P.CONFLICT, P.REJECTED}),
    P.UNVERIFIED: frozenset({P.CLAIMED}),
    P.CONFLICT: frozenset({P.CLAIMED}),
    # New contradictory evidence invalidates prior verification before dispatch.
    P.VERIFIED: frozenset({P.CLAIMED}),
    P.REJECTED: frozenset(),
}


def check_order_transition(before: O, after: O) -> None:
    if after not in ORDER_TRANSITIONS[before]:
        raise DomainError("invalid_transition", "Illegal order transition")


def check_payment_transition(before: P, after: P) -> None:
    if after not in PAYMENT_TRANSITIONS[before]:
        raise DomainError("invalid_transition", "Illegal payment transition")


def allocation_invariant(data: TenantData) -> bool:
    totals: dict[str, int] = {}
    row_orders: dict[str, set[str]] = {}
    order_totals: dict[str, int] = {}
    for a in data.allocations.values():
        if (
            a.order_id not in data.orders
            or a.statement_row_id not in data.statement_amounts
        ):
            return False
        totals[a.statement_row_id] = totals.get(a.statement_row_id, 0) + a.amount_paisa
        row_orders.setdefault(a.statement_row_id, set()).add(a.order_id)
        order_totals[a.order_id] = order_totals.get(a.order_id, 0) + a.amount_paisa
    for row_id, amount in totals.items():
        if amount > data.statement_amounts[row_id] or len(row_orders[row_id]) != 1:
            return False
    return all(
        order.payment_status != P.VERIFIED
        or (order.id in order_totals and order_totals[order.id] >= order.total_paisa)
        for order in data.orders.values()
    )


def payment_ready(order: Order, data: TenantData) -> bool:
    return allocation_invariant(data) and (
        (
            order.payment_mode == PaymentMode.PREPAID
            and order.payment_status == P.VERIFIED
        )
        or (
            order.payment_mode == PaymentMode.COD
            and order.payment_status == P.NOT_REQUIRED
        )
    )


def can_dispatch(order: Order, approval: Approval | None, data: TenantData) -> bool:
    return (
        order.status == O.APPROVED
        and approval is not None
        and approval.kind == "dispatch"
        and data.approvals.get(approval.id) == approval
        and approval.order_id == order.id
        and approval.evidence_version == order.evidence_version
        and approval.order_version == order.version
        and payment_ready(order, data)
    )
