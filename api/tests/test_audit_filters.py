from datetime import UTC, datetime
from unittest.mock import MagicMock, patch

from api.domain.models import Actor, AuditEvent, Role
from api.repo.firestore import FirestoreUnitOfWork
from api.repo.memory import MemoryRepository
from api.services.commerce import CommerceService


def test_audit_filter_is_applied_before_limit_and_remains_tenant_scoped() -> None:
    repo = MemoryRepository()
    repo.seed_member("seller", "owner", Role.OWNER)
    now = datetime(2026, 12, 4, tzinfo=UTC)
    with repo.transaction("seller") as data:
        data.audit = tuple(
            AuditEvent(f"event-{index:03}", "owner", "job.started", "noise", now)
            for index in range(60)
        ) + (AuditEvent("event-900", "staff", "dispatch.approved", "order-one", now),)
    with repo.transaction("other") as data:
        data.audit = (
            AuditEvent("event-901", "staff", "dispatch.approved", "order-one", now),
        )
    service = CommerceService(repo)
    found = service.list_audit(
        Actor("owner", "seller", Role.OWNER),
        limit=1,
        action="dispatch.approved",
        actor_id="staff",
        target_id="order-one",
    )
    assert [event.id for event in found] == ["event-900"]
    assert (
        service.list_audit(
            Actor("owner", "seller", Role.OWNER),
            limit=1,
            cursor="event-900",
            action="dispatch.approved",
        )
        == []
    )


def test_firestore_audit_filters_are_fixed_fields_on_the_seller_collection() -> None:
    uow = FirestoreUnitOfWork(MagicMock(), MagicMock())
    with patch.object(uow, "_query", return_value=[]) as query:
        assert (
            uow.list_audit(
                20,
                None,
                action="dispatch.approved",
                actor_id="staff",
                target_id="order-one",
            )
            == []
        )
    assert query.call_args.kwargs["filters"] == (
        ("action", "dispatch.approved"),
        ("actor_id", "staff"),
        ("target_id", "order-one"),
    )
