import json
from dataclasses import asdict, replace

import pytest

from api.domain.models import AuditEvent, DomainError
from api.repo.codec import decode, encode
from api.tests.test_payments import setup


def test_audit_inspection_exposes_scoped_request_fingerprint_without_private_input() -> (
    None
):
    service, repo, actor, _ = setup()
    service.create_product(actor, "one", "Synthetic private name", 100, 100, 3)
    with repo.transaction(actor.seller_id) as data:
        first = data.audit[-1]
    assert first.input_hash is not None and len(first.input_hash) == 64
    assert first.input_hash != first.before_hash
    assert first.after_hash and first.before_hash
    assert "Synthetic private name" not in json.dumps(asdict(first), default=str)
    assert decode(AuditEvent, encode(first)) == first
    service.create_product(actor, "two", "Different private name", 100, 100, 3)
    with repo.transaction(actor.seller_id) as data:
        second = data.audit[-1]
    assert second.input_hash != first.input_hash
    assert len(service.list_audit(actor)) == 3
    service.create_product(actor, "two", "Different private name", 100, 100, 3)
    assert len(service.list_audit(actor)) == 3
    legacy = encode(first)
    legacy.pop("input_hash")
    assert decode(AuditEvent, legacy).input_hash is None
    with pytest.raises(DomainError):
        replace(first, input_hash="Phone 03001234567")


def test_request_fingerprint_context_does_not_leak_between_transactions() -> None:
    service, repo, actor, pid = setup()
    repo.run(
        actor.seller_id, lambda uow: service._audit(uow, actor, "audit.inspected", pid)
    )
    with repo.transaction(actor.seller_id) as data:
        assert data.audit[-1].input_hash is None
