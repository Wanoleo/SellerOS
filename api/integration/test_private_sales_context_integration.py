import pytest
from cryptography.fernet import Fernet

from api.domain.jobs import JobKind, JobStatus
from api.domain.models import DomainError, PaymentMode
from api.integration.test_message_ingestion_integration import environment
from api.security.sealed_text import SealedTextVault
from api.services.advisory import AdvisoryHandler, AdvisoryService
from api.services.commerce import CommerceService
from api.services.insights import InsightService
from api.services.messages import MessageService
from api.tests.test_business_advisory import Reader


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_owner_retention_plan_retires_private_history_and_replays(storage: str) -> None:
    from api.repo.firestore import FirestoreRepository
    from api.repo.memory import MemoryRepository
    from api.repo.privacy_store import (
        ErasureStore,
        FirestoreErasureStore,
        MemoryErasureStore,
    )
    from api.security.customer_vault import CustomerVault
    from api.security.evidence_storage import MemoryEvidenceStorage
    from api.services.privacy import PrivacyService
    from api.tests.test_jobs import Clock
    from api.tests.test_payments import KEY

    messages, jobs, owner = environment(storage)
    clock = Clock()
    messages.clock = jobs.clock = clock
    vault = CustomerVault(Fernet.generate_key())
    messages.text_vault = SealedTextVault(vault.fernet)
    eraser: ErasureStore
    if isinstance(messages.repo, MemoryRepository):
        eraser = MemoryErasureStore(messages.repo)
    else:
        assert isinstance(messages.repo, FirestoreRepository)
        eraser = FirestoreErasureStore(messages.repo)
    privacy = PrivacyService(
        messages.repo, MemoryEvidenceStorage(), eraser, KEY, vault, enabled=True
    )
    privacy.clock = clock
    current = messages.get_conversation(owner, "conversation")
    paused = messages.set_takeover(
        owner, "pause", current.id, current.version, True, "Seller review"
    )
    original = "Synthetic private note for full retention"
    messages.reply_as_human(owner, "reply", current.id, paused.version, original)
    clock.advance(91 * 86400)
    plan = privacy.purge_expired(owner, "retire", 1)
    assert plan.status == "complete" and plan.conversation_ids == (current.id,)
    assert privacy.purge_expired(owner, "retire", 1) == plan
    assert messages.get_conversation(owner, current.id).replies[-1].text == (
        "Expired conversation content"
    )
    replay = messages.reply_as_human(
        owner, "reply", current.id, paused.version, original
    )
    assert replay.replies[-1].text == "Expired conversation content"


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_retired_conversation_replays_do_not_recover_original_content(
    storage: str,
) -> None:
    from datetime import timedelta

    messages, _, owner = environment(storage)
    messages.text_vault = SealedTextVault(Fernet(Fernet.generate_key()))
    current = messages.get_conversation(owner, "conversation")
    paused = messages.set_takeover(
        owner, "pause", current.id, current.version, True, "Seller review"
    )
    original = "Synthetic private note for retention"
    messages.reply_as_human(owner, "reply", current.id, paused.version, original)
    messages.repo.run(
        owner.seller_id,
        lambda uow: uow.retire_conversation_content(
            current.id, messages.clock.now() + timedelta(days=1)
        ),
    )
    replay = messages.reply_as_human(
        owner, "reply", current.id, paused.version, original
    )
    assert replay.replies[-1].text == "Expired conversation content"
    stored = messages.repo.run(
        owner.seller_id, lambda uow: uow.get_conversation(current.id)
    )
    assert stored is not None and stored.replies[-1].private_text_sealed is None


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_private_takeover_reply_survives_repository_restart_without_plaintext(
    storage: str,
) -> None:
    messages, jobs, owner = environment(storage)
    vault = SealedTextVault(Fernet(Fernet.generate_key()))
    messages.text_vault = vault
    current = messages.get_conversation(owner, "conversation")
    paused = messages.set_takeover(
        owner, "pause", current.id, current.version, True, "Seller review"
    )
    text = "Synthetic seller reply: 03001234567, Example Lane"
    reply = messages.reply_as_human(owner, "reply", current.id, paused.version, text)
    stored = messages.repo.run(
        owner.seller_id, lambda uow: uow.get_conversation(current.id)
    )
    assert stored is not None and text not in repr(stored)
    assert stored.replies[-1].private_text_sealed is not None
    restarted = MessageService(
        messages.repo, jobs, clock=messages.clock, demo_enabled=True, text_vault=vault
    )
    assert (
        restarted.reply_as_human(owner, "reply", current.id, paused.version, text)
        == reply
    )
    assert restarted.get_conversation(owner, current.id).replies[-1].text == text


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_private_message_restart_and_bound_customer_order_query(storage: str) -> None:
    messages, jobs, owner = environment(storage)
    vault = SealedTextVault(Fernet(Fernet.generate_key()))
    messages.text_vault = vault
    text = "Name: Synthetic customer\nPhone: 03001234567\nAddress: Synthetic lane"
    job = messages.ingest_text(owner, "message", "conversation", "client", text)
    restarted = MessageService(
        messages.repo, jobs, clock=messages.clock, demo_enabled=True, text_vault=vault
    )
    assert restarted.ingest_text(owner, "retry", "conversation", "client", text) == job
    with pytest.raises(DomainError):
        restarted.ingest_text(
            owner, "changed", "conversation", "client", "Different details"
        )
    raw = messages.repo.run(
        owner.seller_id, lambda uow: uow.get_message("conversation", job.target_id)
    )
    assert raw is not None and raw.private_text_sealed and "Synthetic" not in repr(raw)
    assert restarted.list_messages(owner, "conversation")[0].text == text
    commerce = CommerceService(messages.repo, clock=messages.clock)
    product = commerce.create_product(owner, "product", "Box", 100000, 100000, 10)
    one = commerce.confirm_order(
        owner, "one", "customer", [(product.id, 1)], PaymentMode.COD
    )
    two = commerce.confirm_order(
        owner, "two", "customer", [(product.id, 1)], PaymentMode.COD
    )
    commerce.confirm_order(
        owner, "other", "different", [(product.id, 1)], PaymentMode.COD
    )
    first = messages.repo.run(
        owner.seller_id, lambda uow: uow.list_customer_orders("customer", 1)
    )
    rest = messages.repo.run(
        owner.seller_id,
        lambda uow: uow.list_customer_orders("customer", 10, first[0].id),
    )
    assert {order.id for order in first + rest} == {one.id, two.id}


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_private_advisory_repository_restart_and_completion_parity(
    storage: str,
) -> None:
    messages, jobs, owner = environment(storage)
    vault = SealedTextVault(Fernet(Fernet.generate_key()))
    service = AdvisoryService(messages.repo, jobs, vault, clock=messages.clock)
    accepted = service.submit(owner, "ask", "copilot", "How much income today?", "en")
    restarted = AdvisoryService(messages.repo, jobs, vault, clock=messages.clock)
    assert (
        restarted.submit(owner, "ask", "copilot", "How much income today?", "en")
        == accepted
    )
    jobs.handlers[JobKind.BUSINESS_ADVISORY] = AdvisoryHandler(
        restarted, InsightService(messages.repo, clock=messages.clock), Reader()
    )
    result = jobs.run_once(owner, accepted["run_id"], "worker")
    assert result is not None and result.status == JobStatus.SUCCEEDED
    assert (
        restarted.result(owner, accepted["advisory_id"])["result"]["numbers"][
            "fulfilled_revenue_paisa"
        ]
        == 0
    )
    stored = messages.repo.run(owner.seller_id, lambda uow: uow.list_advisories(10))
    assert (
        len(stored) == 1 and stored[0].version == 2 and "income" not in repr(stored[0])
    )
