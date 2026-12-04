"""Strict document boundary. Do not silently coerce persisted money or enum states."""

from dataclasses import asdict
from datetime import datetime
from typing import Any, cast

from api.domain.advisory import AdvisoryRequest
from api.domain.backend import (
    BusinessSettings,
    ClarificationDraft,
    Investigation,
    ReceiptSubmission,
    StatementProposal,
)
from api.domain.customers import CustomerProfile
from api.domain.evidence import Evidence
from api.domain.graph import GraphEdge, GraphNode
from api.domain.jobs import Job, JobKind, JobStatus
from api.domain.limits import RateWindow
from api.domain.messages import Conversation, ConversationReply, Message, MessageRef
from api.domain.models import (
    Allocation,
    Approval,
    AuditEvent,
    AuditInput,
    AuditOutput,
    DomainError,
    ImportRowError,
    Membership,
    Order,
    OrderItem,
    OrderStatus,
    PaymentMode,
    PaymentStatus,
    Product,
    StatementImport,
    StatementRow,
)
from api.domain.payments import PaymentClaim
from api.domain.privacy import ErasureRequest, PrivacyPolicy, RetentionPlan
from api.domain.reservations import ReservationSettings
from api.domain.voice import VoiceAsset

type Record = (
    Membership
    | AdvisoryRequest
    | VoiceAsset
    | RetentionPlan
    | PrivacyPolicy
    | ErasureRequest
    | CustomerProfile
    | ReceiptSubmission
    | BusinessSettings
    | Investigation
    | ClarificationDraft
    | StatementProposal
    | Product
    | Order
    | Allocation
    | Approval
    | AuditEvent
    | StatementRow
    | StatementImport
    | PaymentClaim
    | Job
    | RateWindow
    | ReservationSettings
    | Conversation
    | Message
    | MessageRef
    | Evidence
    | GraphNode
    | GraphEdge
)


def encode(record: Record) -> dict[str, Any]:
    payload = {"schema_version": 1, **asdict(record)}
    if isinstance(record, Product):
        payload["variant_attributes"] = dict(record.variant_attributes)
    if isinstance(record, ErasureRequest):
        payload["receipts"] = [
            {"key": key, "payload": digest, "version": version, "phase": phase}
            for key, digest, version, phase in record.receipts
        ]
    if isinstance(record, RetentionPlan):
        payload["messages"] = [
            {"conversation_id": cid, "message_id": mid} for cid, mid in record.messages
        ]
    if isinstance(record, Job):
        payload["next_attempt"] = payload.pop("not_before")
    return payload


def decode[T](model: type[T], raw: dict[str, Any]) -> T:
    try:
        if type(raw.get("schema_version")) is not int or raw["schema_version"] != 1:
            raise ValueError("Unsupported schema")
        values = {
            k: v
            for k, v in raw.items()
            if k not in {"schema_version", "updated_at", "created_at"}
        }
        if model in (Approval, AuditEvent):
            ts = raw["created_at"]
            if (
                not isinstance(ts, datetime)
                or ts.tzinfo is None
                or ts.utcoffset() is None
            ):
                raise ValueError("Timezone missing")
            values["created_at"] = ts
        if model is AuditEvent:
            if values.get("input_summary") is not None:
                values["input_summary"] = AuditInput(**values["input_summary"])
            if values.get("output_summary") is not None:
                values["output_summary"] = AuditOutput(**values["output_summary"])
        if model is Order:
            values["items"] = tuple(OrderItem(**item) for item in values["items"])
            values["status"] = OrderStatus(values["status"])
            values["payment_mode"] = PaymentMode(values["payment_mode"])
            values["payment_status"] = PaymentStatus(values["payment_status"])
        if model is Conversation:
            values["replies"] = tuple(
                ConversationReply(**reply) for reply in values.get("replies", ())
            )
        if model is Product:
            values["photo_evidence_ids"] = tuple(values.get("photo_evidence_ids", ()))
            attributes = values.get("variant_attributes", {})
            values["variant_attributes"] = (
                tuple(sorted(attributes.items()))
                if isinstance(attributes, dict)
                else tuple(tuple(pair) for pair in attributes)
            )
        if model is ErasureRequest:
            values["receipts"] = tuple(
                (
                    receipt["key"],
                    receipt["payload"],
                    receipt["version"],
                    receipt["phase"],
                )
                for receipt in values.get("receipts", ())
            )
        if model is StatementImport:
            values["row_errors"] = tuple(
                ImportRowError(**item) for item in values["row_errors"]
            )
        if model is PaymentClaim:
            values["status"] = PaymentStatus(values["status"])
        if model is Investigation:
            values["rule_codes"] = tuple(values["rule_codes"])
            values["explanations"] = tuple(values["explanations"])
        if model is StatementProposal:
            values["rows"] = tuple(StatementRow(**row) for row in values["rows"])
        if model is RetentionPlan:
            values["conversation_ids"] = tuple(values.get("conversation_ids", ()))
            values["advisory_ids"] = tuple(values.get("advisory_ids", ()))
            values["evidence_ids"] = tuple(values["evidence_ids"])
            values["voice_ids"] = tuple(values.get("voice_ids", ()))
            values["messages"] = tuple(
                (pair["conversation_id"], pair["message_id"])
                for pair in values["messages"]
            )
        if model is Job:
            if "not_before" in values:
                raise ValueError("Unsupported job document alias")
            values["not_before"] = values.pop("next_attempt")
            values["status"] = JobStatus(values["status"])
            values["kind"] = JobKind(values["kind"])
        # This is the sole dynamic constructor boundary for persisted dataclasses.
        return cast(T, cast(Any, model)(**values))
    except (KeyError, TypeError, ValueError, AttributeError, DomainError) as exc:
        raise DomainError(
            "invalid_storage", "Stored record requires review", 503
        ) from exc


def encode_result(result: object) -> dict[str, Any]:
    if isinstance(result, Membership):
        return {"kind": "membership", "value": encode(result)}
    for kind, model in EXTRA_RESULTS.items():
        if isinstance(result, model):
            return {"kind": kind, "value": encode(cast(Record, result))}
    if isinstance(result, Evidence):
        return {"kind": "evidence", "value": encode(result)}
    if isinstance(result, Conversation):
        return {"kind": "conversation", "value": encode(result)}
    if isinstance(result, ReservationSettings):
        return {"kind": "reservation_settings", "value": encode(result)}
    if isinstance(result, Product):
        return {"kind": "product", "value": encode(result)}
    if isinstance(result, Order):
        return {"kind": "order", "value": encode(result)}
    if isinstance(result, StatementImport):
        return {"kind": "statement_import", "value": encode(result)}
    if isinstance(result, PaymentClaim):
        return {"kind": "payment_claim", "value": encode(result)}
    if isinstance(result, Job):
        return {"kind": "job", "value": encode(result)}
    raise DomainError("invalid_replay", "Unsupported replay result", 503)


def decode_result(
    raw: dict[str, Any],
) -> (
    Membership
    | AdvisoryRequest
    | Product
    | Order
    | StatementImport
    | PaymentClaim
    | Job
    | ReservationSettings
    | Conversation
    | Evidence
    | BusinessSettings
    | Investigation
    | ClarificationDraft
    | StatementProposal
):
    if raw.get("kind") == "membership":
        return decode(Membership, raw["value"])
    if raw.get("kind") in EXTRA_RESULTS:
        return decode(EXTRA_RESULTS[raw["kind"]], raw.get("value", {}))
    if raw.get("kind") == "evidence":
        return decode(Evidence, raw.get("value", {}))
    if raw.get("kind") == "conversation":
        return decode(Conversation, raw.get("value", {}))
    if raw.get("kind") == "reservation_settings":
        return decode(ReservationSettings, raw.get("value", {}))
    if raw.get("kind") == "product":
        return decode(Product, raw.get("value", {}))
    if raw.get("kind") == "order":
        return decode(Order, raw.get("value", {}))
    if raw.get("kind") == "statement_import":
        return decode(StatementImport, raw.get("value", {}))
    if raw.get("kind") == "payment_claim":
        return decode(PaymentClaim, raw.get("value", {}))
    if raw.get("kind") == "job":
        return decode(Job, raw.get("value", {}))
    raise DomainError("invalid_storage", "Stored replay requires review", 503)


EXTRA_RESULTS = {
    "advisory_request": AdvisoryRequest,
    "voice_asset": VoiceAsset,
    "retention_plan": RetentionPlan,
    "privacy_policy": PrivacyPolicy,
    "erasure_request": ErasureRequest,
    "customer_profile": CustomerProfile,
    "business_settings": BusinessSettings,
    "investigation": Investigation,
    "clarification_draft": ClarificationDraft,
    "statement_proposal": StatementProposal,
}
