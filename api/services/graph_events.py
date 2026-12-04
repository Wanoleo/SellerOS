"""Deterministic graph event staging; never queries collections after writes."""

from datetime import datetime

from api.domain.graph import GraphEdge, GraphNode, edge_id, node_id
from api.domain.models import (
    Allocation,
    AuditEvent,
    DomainError,
    Order,
    PaymentStatus,
    StatementRow,
)
from api.domain.payments import PaymentClaim
from api.repo.base import UnitOfWork
from api.services.execution import current_fence

ORDER_ACTIONS = {
    "order.conversation_linked",
    "shipment.delivered_simulated",
    "order.confirmed",
    "order.cancelled",
    "order.expired",
    "dispatch.approved",
    "dispatch.simulated",
    "evidence.invalidated_approval",
    "payment.held",
    "payment.claimed",
    "payment.verified",
    "payment.incident",
    "payment.override_requested",
}


def _node(
    uow: UnitOfWork,
    kind: str,
    reference: str,
    source: str,
    ts: datetime,
    label: str | None = None,
) -> str:
    identity = node_id(kind, reference)
    if uow.get_graph_node(identity) is None:
        uow.put_graph_node(
            GraphNode(identity, kind, reference, source, ts, label or kind)
        )
    return identity


def _edge(
    uow: UnitOfWork,
    start: str,
    end: str,
    kind: str,
    ts: datetime,
    *,
    order_id: str | None,
    source: str,
    reference: str | None = None,
    basis: str = "relationship",
    related: str | None = None,
) -> None:
    identity = edge_id(order_id, related, start, end, kind, basis, reference)
    if uow.get_graph_edge(identity) is None:
        uow.put_graph_edge(
            GraphEdge(
                identity,
                order_id,
                related,
                start,
                end,
                kind,
                basis,
                reference,
                source,
                ts,
            )
        )


def _order_nodes(uow: UnitOfWork, order: Order, ts: datetime) -> str:
    source = "agent" if current_fence.get() is not None else "human"
    customer = _node(uow, "customer", order.customer_id, "customer", ts)
    root = _node(uow, "order", order.id, source, ts)
    reservation = _node(uow, "reservation", order.id, source, ts)
    _edge(uow, customer, root, "placed", ts, order_id=order.id, source="customer")
    _edge(uow, root, reservation, "reserves", ts, order_id=order.id, source=source)
    return root


def record_order_event(uow: UnitOfWork, event: AuditEvent) -> None:
    if event.action not in ORDER_ACTIONS:
        return
    order = uow.get_order(event.target_id)
    if order is None:
        raise DomainError("invalid_graph", "Order event requires an order", 503)
    root = _order_nodes(uow, order, event.created_at)
    decision = event.action in {"payment.held", "payment.verified"}
    source = "agent" if decision or current_fence.get() is not None else "human"
    action = _node(
        uow,
        "decision" if decision else "action",
        event.id,
        source,
        event.created_at,
        event.action,
    )
    _edge(
        uow,
        root,
        action,
        "decided_by" if decision else "caused_by",
        event.created_at,
        order_id=order.id,
        source=source,
        basis="event",
    )
    if event.action == "dispatch.simulated":
        shipment = _node(
            uow, "shipment", order.id, source, event.created_at, "SimulatedCourier"
        )
        _edge(
            uow,
            root,
            shipment,
            "ships",
            event.created_at,
            order_id=order.id,
            source=source,
        )


def record_statement_row(uow: UnitOfWork, row: StatementRow, ts: datetime) -> None:
    _node(uow, "statement_row", row.id, "merchant", ts)


def record_backfilled_allocation(
    uow: UnitOfWork,
    order: Order,
    row: StatementRow,
    allocation: Allocation,
    ts: datetime,
) -> None:
    if allocation.order_id != order.id or allocation.statement_row_id != row.id:
        raise DomainError("invalid_graph", "Allocation scope mismatch", 503)
    root = _order_nodes(uow, order, ts)
    record_statement_row(uow, row, ts)
    _edge(
        uow,
        node_id("statement_row", row.id),
        root,
        "allocates",
        ts,
        order_id=order.id,
        source="merchant",
        reference=row.reference_digest,
        basis="allocation",
    )


def record_backfill_action(
    uow: UnitOfWork, order: Order, action_id: str, ts: datetime
) -> None:
    root = _order_nodes(uow, order, ts)
    action = _node(uow, "action", action_id, "human", ts, "canonical_backfill")
    _edge(
        uow,
        root,
        action,
        "caused_by",
        ts,
        order_id=order.id,
        source="human",
        basis="event",
    )


def record_order_conversation(
    uow: UnitOfWork, order: Order, cid: str, ts: datetime, *, source: str = "customer"
) -> None:
    conversation = _node(uow, "conversation", cid, "customer", ts)
    root = _order_nodes(uow, order, ts)
    _edge(uow, conversation, root, "contains", ts, order_id=order.id, source=source)
    stored = uow.get_conversation(cid)
    if stored is not None and stored.version > 1:
        for message in uow.list_messages(cid, 1, stored.version - 2):
            child = _node(uow, "message", message.id, "customer", message.ts)
            _edge(
                uow,
                conversation,
                child,
                "contains",
                ts,
                order_id=order.id,
                source="customer",
            )


def record_receipt_message(
    uow: UnitOfWork, order: Order, cid: str, mid: str, eid: str, ts: datetime
) -> None:
    root = _order_nodes(uow, order, ts)
    conversation = _node(uow, "conversation", cid, "customer", ts)
    message = _node(uow, "message", mid, "customer", ts)
    receipt = _node(uow, "receipt", eid, "customer", ts)
    _edge(uow, conversation, root, "contains", ts, order_id=order.id, source="customer")
    _edge(
        uow, conversation, message, "contains", ts, order_id=order.id, source="customer"
    )
    _edge(uow, message, receipt, "contains", ts, order_id=order.id, source="customer")


def _claim_nodes(uow: UnitOfWork, claim: PaymentClaim, ts: datetime) -> str:
    order = uow.get_order(claim.order_id)
    if order is None:
        raise DomainError("invalid_graph", "Claim event requires an order", 503)
    root = _order_nodes(uow, order, ts)
    node = _node(uow, "claim", claim.id, "customer", ts)
    receipt = _node(uow, "receipt", claim.evidence_id, "customer", ts)
    reference = _node(uow, "txn_ref", claim.reference_digest, "customer", ts)
    _edge(
        uow,
        root,
        node,
        "claims_payment",
        ts,
        order_id=order.id,
        source="customer",
        reference=claim.reference_digest,
    )
    _edge(
        uow,
        node,
        receipt,
        "contains",
        ts,
        order_id=order.id,
        source="customer",
        reference=claim.reference_digest,
    )
    _edge(
        uow,
        node,
        reference,
        "contains",
        ts,
        order_id=order.id,
        source="customer",
        reference=claim.reference_digest,
    )
    return node


def record_claim_graph(
    uow: UnitOfWork,
    claim: PaymentClaim,
    duplicates: tuple[PaymentClaim, ...],
    ts: datetime,
) -> None:
    current = _claim_nodes(uow, claim, ts)
    for other in duplicates:
        previous = _claim_nodes(uow, other, ts)
        orders = sorted((claim.order_id, other.order_id))
        nodes = sorted((current, previous))
        for basis, equal in (
            ("reference", claim.reference_digest == other.reference_digest),
            ("sha256", claim.evidence_sha256 == other.evidence_sha256),
            (
                "perceptual_hash",
                claim.reference_digest != other.reference_digest
                and claim.evidence_sha256 != other.evidence_sha256,
            ),
        ):
            if equal:
                _edge(
                    uow,
                    nodes[0],
                    nodes[1],
                    "duplicates",
                    ts,
                    order_id=orders[0],
                    related=orders[1],
                    source="customer",
                    reference=claim.reference_digest,
                    basis=basis,
                )


def record_reconciliation_graph(
    uow: UnitOfWork,
    claim: PaymentClaim,
    row: StatementRow | None,
    outcome: PaymentStatus,
    ts: datetime,
) -> None:
    current = _claim_nodes(uow, claim, ts)
    if outcome == PaymentStatus.CONFLICT:
        _edge(
            uow,
            current,
            node_id("order", claim.order_id),
            "conflicts_with",
            ts,
            order_id=claim.order_id,
            source="customer",
            reference=claim.reference_digest,
            basis="recorded_conflict",
        )
    if row is None:
        return
    record_statement_row(uow, row, ts)
    merchant = node_id("statement_row", row.id)
    reference = _node(uow, "txn_ref", row.reference_digest, "merchant", ts)
    _edge(
        uow,
        merchant,
        reference,
        "matches",
        ts,
        order_id=None,
        source="merchant",
        reference=row.reference_digest,
        basis="reference",
    )
    if outcome == PaymentStatus.VERIFIED:
        _edge(
            uow,
            current,
            merchant,
            "matches",
            ts,
            order_id=claim.order_id,
            source="merchant",
            reference=row.reference_digest,
            basis="allocation",
        )
        _edge(
            uow,
            merchant,
            node_id("order", claim.order_id),
            "allocates",
            ts,
            order_id=claim.order_id,
            source="merchant",
            reference=row.reference_digest,
            basis="allocation",
        )
