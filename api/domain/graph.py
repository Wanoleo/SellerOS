import json
from dataclasses import dataclass
from datetime import datetime, timedelta
from hashlib import sha256
from typing import TypedDict

from api.domain.models import DomainError, identifier

NODE_KINDS = {
    "customer",
    "conversation",
    "message",
    "order",
    "receipt",
    "claim",
    "statement_row",
    "txn_ref",
    "reservation",
    "shipment",
    "decision",
    "action",
}
EDGE_KINDS = {
    "placed",
    "contains",
    "claims_payment",
    "matches",
    "conflicts_with",
    "duplicates",
    "allocates",
    "reserves",
    "ships",
    "decided_by",
    "caused_by",
}
SOURCES = {"customer", "merchant", "agent", "human"}
MAX_GRAPH_NODES, MAX_GRAPH_EDGES, MAX_GRAPH_ROOTS = 75, 100, 5


def node_id(kind: str, reference: str) -> str:
    return sha256(json.dumps([kind, identifier(reference)]).encode()).hexdigest()


def edge_id(
    order_id: str | None,
    related_order_id: str | None,
    from_id: str,
    to_id: str,
    kind: str,
    basis: str,
    reference_digest: str | None,
) -> str:
    return sha256(
        json.dumps(
            [order_id, related_order_id, from_id, to_id, kind, basis, reference_digest]
        ).encode()
    ).hexdigest()


def provenance(source: str, ts: datetime) -> None:
    if (
        source not in SOURCES
        or not isinstance(ts, datetime)
        or ts.utcoffset() != timedelta(0)
    ):
        raise DomainError("invalid_graph", "Valid graph provenance required", 422)


@dataclass(frozen=True)
class GraphNode:
    id: str
    kind: str
    ref_id: str
    source: str
    ts: datetime
    label: str

    def __post_init__(self) -> None:
        provenance(self.source, self.ts)
        if self.kind not in NODE_KINDS or self.id != node_id(self.kind, self.ref_id):
            raise DomainError("invalid_graph", "Invalid graph node identity", 422)
        if (
            not self.label
            or len(self.label) > 100
            or any(
                not c.isascii() or not (c.isalnum() or c in "._-") for c in self.label
            )
        ):
            raise DomainError("invalid_graph", "Invalid graph label", 422)


@dataclass(frozen=True)
class GraphEdge:
    id: str
    order_id: str | None
    related_order_id: str | None
    from_id: str
    to_id: str
    kind: str
    basis: str
    reference_digest: str | None
    source: str
    ts: datetime

    def __post_init__(self) -> None:
        provenance(self.source, self.ts)
        for value in (self.from_id, self.to_id):
            identifier(value)
        for order_reference in (self.order_id, self.related_order_id):
            if order_reference is not None:
                identifier(order_reference)
        if self.reference_digest is not None and (
            len(self.reference_digest) != 64
            or any(c not in "0123456789abcdef" for c in self.reference_digest)
        ):
            raise DomainError("invalid_graph", "Invalid graph reference digest", 422)
        if self.kind not in EDGE_KINDS or self.basis not in {
            "relationship",
            "event",
            "reference",
            "sha256",
            "perceptual_hash",
            "allocation",
            "recorded_conflict",
        }:
            raise DomainError("invalid_graph", "Invalid graph edge", 422)
        if self.related_order_id is not None and (
            self.order_id is None
            or self.related_order_id == self.order_id
            or self.kind != "duplicates"
        ):
            raise DomainError("invalid_graph", "Invalid graph order relationship", 422)
        if self.id != edge_id(
            self.order_id,
            self.related_order_id,
            self.from_id,
            self.to_id,
            self.kind,
            self.basis,
            self.reference_digest,
        ):
            raise DomainError("invalid_graph", "Invalid graph edge identity", 422)


class GraphSnapshot(TypedDict):
    order_id: str | None
    reference_fingerprint: str | None
    nodes: list[GraphNode]
    edges: list[GraphEdge]
    details: dict[str, dict[str, str | int | bool | None]]
    states: dict[str, dict[str, str | int]]
    explanations: list[str]
    backfill_required: bool
