import json
from dataclasses import asdict

import pytest

from api.domain.models import (
    AuditEvent,
    AuditInput,
    AuditOutput,
    DomainError,
    PaymentMode,
)
from api.repo.codec import decode, encode
from api.tests.test_payments import setup


def test_audit_has_safe_structured_inputs_outputs_and_roundtrips_legacy_records() -> (
    None
):
    service, repo, actor, pid = setup()
    order = service.confirm_order(
        actor, "order", "synthetic-customer", [(pid, 1)], PaymentMode.PREPAID
    )
    with repo.transaction(actor.seller_id) as data:
        event = data.audit[-1]
    assert event.input_summary is not None and event.output_summary is not None
    assert event.input_summary.actor_role == "owner"
    assert event.input_summary.execution == "human"
    assert event.input_summary.request_hash == event.input_hash
    assert event.output_summary.record_kind == "order"
    assert event.output_summary.order_status == order.status
    assert event.output_summary.payment_status == "AWAITING"
    assert event.output_summary.record_version == order.version
    assert decode(AuditEvent, encode(event)) == event
    raw = json.dumps(asdict(event), default=str)
    assert "synthetic-customer" not in raw and "500000" not in raw
    old = encode(event)
    old.pop("input_summary")
    old.pop("output_summary")
    assert decode(AuditEvent, old).input_summary is None


@pytest.mark.parametrize(
    "value", ["Phone 03001234567", "Owner Name", "VERIFIED by Gemini"]
)
def test_audit_projection_cannot_be_used_as_a_private_text_channel(value: str) -> None:
    with pytest.raises(DomainError):
        AuditInput(value, "human", None)
    with pytest.raises(DomainError):
        AuditOutput("order", order_status=value)


def test_audit_projection_does_not_accept_state_fields_for_wrong_record_kind() -> None:
    with pytest.raises(DomainError):
        AuditOutput("product", order_status="APPROVED")
