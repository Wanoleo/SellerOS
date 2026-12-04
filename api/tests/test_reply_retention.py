import pytest

from api.domain.models import Actor, DomainError, Role
from api.repo.memory import MemoryRepository
from api.security.sealed_text import SealedTextVault
from api.services.jobs import JobService
from api.services.messages import MessageService
from api.tests.test_backend_owned_features import environment


def test_retention_removes_expired_reply_bodies_and_replay_copies_but_keeps_audit() -> (
    None
):
    payments, _, customers, privacy, owner, clock = environment()
    assert isinstance(payments.repo, MemoryRepository)
    messages = MessageService(
        payments.repo,
        JobService(payments.repo, clock=clock),
        clock=clock,
        demo_enabled=True,
        text_vault=SealedTextVault(customers.vault.fernet),
    )
    conversation = messages.open_simulated_conversation(
        owner, "open", "conversation", "customer"
    )
    paused = messages.set_takeover(
        owner, "pause", conversation.id, conversation.version, True, "Seller review"
    )
    original = "Synthetic private delivery instructions"
    sent = messages.reply_as_human(
        owner, "reply", conversation.id, paused.version, original
    )
    with payments.repo.transaction(owner.seller_id) as data:
        audit = data.audit
        original_ciphertext = (
            data.conversations[conversation.id].replies[-1].private_text_sealed
        )
    clock.advance(91 * 86400)
    plan = privacy.purge_expired(owner, "retention", 1)
    assert plan.status == "complete" and plan.conversation_ids == (conversation.id,)
    assert privacy.purge_expired(owner, "retention", 1) == plan
    current = messages.get_conversation(owner, conversation.id)
    assert current.replies[-1].id == sent.replies[-1].id
    assert current.replies[-1].text == "Expired conversation content"
    assert (
        current.sales_state is None
        and current.sales_reply == "Expired conversation content"
    )
    with payments.repo.transaction(owner.seller_id) as data:
        assert data.audit[: len(audit)] == audit
        assert all(
            reply.private_text_sealed is None
            for reply in data.conversations[conversation.id].replies
        )
        assert original not in repr(data.idempotency)
        assert original_ciphertext is not None and original_ciphertext not in repr(
            data.idempotency
        )
    replay = messages.reply_as_human(
        owner, "reply", conversation.id, paused.version, original
    )
    assert replay.replies[-1].text == "Expired conversation content"


def test_retention_preserves_recently_active_history_and_rejects_staff() -> None:
    payments, _, customers, privacy, owner, clock = environment()
    messages = MessageService(
        payments.repo,
        JobService(payments.repo, clock=clock),
        clock=clock,
        demo_enabled=True,
        text_vault=SealedTextVault(customers.vault.fernet),
    )
    conversation = messages.open_simulated_conversation(
        owner, "open", "conversation", "customer"
    )
    paused = messages.set_takeover(
        owner, "pause", conversation.id, conversation.version, True, "Seller review"
    )
    old = messages.reply_as_human(
        owner, "reply", conversation.id, paused.version, "Old private note"
    )
    clock.advance(89 * 86400)
    messages.reply_as_human(
        owner, "recent", conversation.id, old.version, "Recent private note"
    )
    clock.advance(2 * 86400)
    plan = privacy.purge_expired(owner, "retention", 1)
    assert plan.conversation_ids == ()
    assert (
        messages.get_conversation(owner, conversation.id).replies[-1].text
        == "Recent private note"
    )
    with pytest.raises(DomainError):
        privacy.purge_expired(
            Actor("staff", owner.seller_id, Role.STAFF), "staff-purge", 1
        )


def test_retention_rechecks_activity_after_planning_before_removing_history() -> None:
    from collections.abc import Callable
    from unittest.mock import patch

    from api.repo.base import UnitOfWork

    payments, _, customers, privacy, owner, clock = environment()
    messages = MessageService(
        payments.repo,
        JobService(payments.repo, clock=clock),
        clock=clock,
        demo_enabled=True,
        text_vault=SealedTextVault(customers.vault.fernet),
    )
    current = messages.open_simulated_conversation(
        owner, "open", "conversation", "customer"
    )
    paused = messages.set_takeover(
        owner, "pause", current.id, current.version, True, "Seller review"
    )
    messages.reply_as_human(
        owner, "reply", current.id, paused.version, "Old private note"
    )
    clock.advance(91 * 86400)
    original_read = privacy._read

    def raced_read[T](actor: Actor, work: Callable[[UnitOfWork], T]) -> T:
        result = original_read(actor, work)
        latest = messages.get_conversation(owner, current.id)
        messages.reply_as_human(
            owner,
            "raced-reply",
            current.id,
            latest.version,
            "New private note during cleanup",
        )
        return result

    with patch.object(privacy, "_read", side_effect=raced_read):
        plan = privacy.purge_expired(owner, "retention", 1)
    assert plan.status == "complete" and plan.skipped_active == 1
    assert (
        messages.get_conversation(owner, current.id).replies[-1].text
        == "New private note during cleanup"
    )


def test_reply_retention_overflow_fails_atomically_instead_of_claiming_completion() -> (
    None
):
    payments, _, customers, privacy, owner, clock = environment()
    assert isinstance(payments.repo, MemoryRepository)
    messages = MessageService(
        payments.repo,
        JobService(payments.repo, clock=clock),
        clock=clock,
        demo_enabled=True,
        text_vault=SealedTextVault(customers.vault.fernet),
    )
    current = messages.open_simulated_conversation(
        owner, "open", "conversation", "customer"
    )
    paused = messages.set_takeover(
        owner, "pause", current.id, current.version, True, "Seller review"
    )
    messages.reply_as_human(
        owner,
        "reply",
        current.id,
        paused.version,
        "Private note that must remain intact on failure",
    )
    with payments.repo.transaction(owner.seller_id) as data:
        stored = data.conversations[current.id]
        for index in range(101):
            data.idempotency[f"legacy-{index}"] = ("a" * 64, stored)
    clock.advance(91 * 86400)
    with pytest.raises(DomainError) as error:
        privacy.purge_expired(owner, "retention", 1)
    assert error.value.code == "retention_limit"
    with payments.repo.transaction(owner.seller_id) as data:
        assert data.conversations[current.id] == stored
        assert all(plan.status == "pending" for plan in data.retention_plans.values())


def test_firestore_reply_retirement_stages_scoped_conversation_and_replay_changes() -> (
    None
):
    from datetime import UTC, datetime, timedelta
    from unittest.mock import MagicMock, patch

    from api.domain.messages import Conversation, ConversationReply
    from api.repo.codec import decode, decode_result, encode, encode_result
    from api.repo.firestore import FirestoreUnitOfWork

    now = datetime(2026, 12, 4, tzinfo=UTC)
    conversation = Conversation(
        "conversation",
        "customer",
        now,
        replies=(
            ConversationReply(
                "reply", "Synthetic legacy text", "human", now, "message"
            ),
        ),
        sales_reply="Synthetic legacy text",
    )
    replay = {
        "schema_version": 1,
        "created_at": now,
        "digest": "a" * 64,
        "result": encode_result(conversation),
    }
    uow = FirestoreUnitOfWork(MagicMock(), MagicMock())
    uow.cache["conversations", conversation.id] = encode(conversation) | {
        "created_at": now
    }
    uow.cache["idempotency", "receipt"] = replay
    with patch.object(
        uow, "_query", return_value=[replay | {"id": "receipt"}]
    ) as query:
        uow.retire_conversation_content(conversation.id, now + timedelta(days=1))
    assert query.call_args.kwargs["filters"] == (
        ("result.kind", "conversation"),
        ("result.value.id", conversation.id),
    )
    assert query.call_args.kwargs["include_document_id"] is True
    retired = decode(Conversation, uow.pending["conversations", conversation.id])
    assert retired.replies[-1].text == "Expired conversation content"
    saved = decode_result(uow.pending["idempotency", "receipt"]["result"])
    assert (
        isinstance(saved, Conversation)
        and saved.replies[-1].text == "Expired conversation content"
    )


def test_firestore_metadata_query_retains_document_id_for_replay_cleanup() -> None:
    from unittest.mock import MagicMock

    from api.repo.firestore import FirestoreUnitOfWork

    root, transaction = MagicMock(), MagicMock()
    query = root.collection.return_value
    query.order_by.return_value = query
    query.limit.return_value = query
    snapshot = MagicMock()
    snapshot.id = "receipt"
    snapshot.to_dict.return_value = {"digest": "a" * 64}
    query.stream.return_value = [snapshot]
    result = FirestoreUnitOfWork(root, transaction)._query(
        "idempotency", limit=1, include_document_id=True
    )
    assert result[0]["id"] == "receipt"


def test_normal_repository_writes_still_cannot_rewrite_reply_history() -> None:
    from dataclasses import replace

    from api.domain.messages import ConversationReply
    from api.tests.test_messages import setup

    messages, _, repo, owner = setup()
    current = messages.get_conversation(owner, "conversation")
    reply = ConversationReply(
        "reply", "Original synthetic text", "agent", messages.clock.now(), "message"
    )
    repo.run(
        owner.seller_id,
        lambda uow: uow.put_conversation(
            replace(current, replies=(reply,), version=current.version + 1)
        ),
    )
    current = messages.get_conversation(owner, current.id)
    altered = replace(
        current,
        replies=(replace(reply, text="Unauthorized rewrite"),),
        version=current.version + 1,
    )
    with pytest.raises(DomainError):
        repo.run(owner.seller_id, lambda uow: uow.put_conversation(altered))
    assert messages.get_conversation(owner, current.id) == current


def test_firestore_replay_overflow_matches_memory_error_and_stages_no_changes() -> None:
    from datetime import UTC, datetime
    from unittest.mock import MagicMock, patch

    from api.domain.messages import Conversation
    from api.repo.codec import encode
    from api.repo.firestore import FirestoreUnitOfWork

    now = datetime(2026, 12, 4, tzinfo=UTC)
    current = Conversation("conversation", "customer", now)
    uow = FirestoreUnitOfWork(MagicMock(), MagicMock())
    uow.cache["conversations", current.id] = encode(current) | {"created_at": now}
    with (
        patch.object(
            uow,
            "_query",
            side_effect=DomainError("workload_limit", "Synthetic overflow", 503),
        ),
        pytest.raises(DomainError) as error,
    ):
        uow.retire_conversation_content(current.id, now)
    assert error.value.code == "retention_limit" and not uow.pending and not uow.deletes


def test_retention_is_tenant_scoped_and_old_versions_cannot_write_after_cleanup() -> (
    None
):
    payments, _, customers, privacy, owner, clock = environment()
    messages = MessageService(
        payments.repo,
        JobService(payments.repo, clock=clock),
        clock=clock,
        demo_enabled=True,
        text_vault=SealedTextVault(customers.vault.fernet),
    )
    other = Actor(owner.uid, "other", Role.OWNER)
    versions = {}
    for actor in (owner, other):
        current = messages.open_simulated_conversation(
            actor, "open", "conversation", "customer"
        )
        paused = messages.set_takeover(
            actor, "pause", current.id, current.version, True, "Seller review"
        )
        versions[actor.seller_id] = messages.reply_as_human(
            actor, "reply", current.id, paused.version, "Synthetic private note"
        ).version
    clock.advance(91 * 86400)
    privacy.purge_expired(owner, "retention", 1)
    retired = messages.get_conversation(owner, "conversation")
    assert retired.version == versions[owner.seller_id] + 1
    assert retired.replies[-1].text == "Expired conversation content"
    untouched = messages.get_conversation(other, "conversation")
    assert untouched.replies[-1].text == "Synthetic private note"
    assert untouched.version == versions[other.seller_id]
    with pytest.raises(DomainError) as stale:
        messages.reply_as_human(
            owner, "stale-reply", retired.id, versions[owner.seller_id], "Stale note"
        )
    assert stale.value.status == 409
    assert messages.get_conversation(owner, retired.id) == retired
    updated = messages.reply_as_human(
        owner, "fresh-reply", retired.id, retired.version, "Fresh private note"
    )
    assert updated.replies[-1].text == "Fresh private note"
    assert updated.replies[-2].text == "Expired conversation content"


def test_cleanup_batches_progress_without_revisiting_retired_histories() -> None:
    payments, _, customers, privacy, owner, clock = environment()
    messages = MessageService(
        payments.repo,
        JobService(payments.repo, clock=clock),
        clock=clock,
        demo_enabled=True,
        text_vault=SealedTextVault(customers.vault.fernet),
    )
    for cid in ("first", "second"):
        current = messages.open_simulated_conversation(
            owner, "open-" + cid, cid, "customer"
        )
        paused = messages.set_takeover(
            owner, "pause-" + cid, cid, current.version, True, "Seller review"
        )
        messages.reply_as_human(
            owner, "reply-" + cid, cid, paused.version, "Synthetic private note"
        )
    clock.advance(91 * 86400)
    first = privacy.purge_expired(owner, "retention-first", 1)
    second = privacy.purge_expired(owner, "retention-second", 1)
    assert first.conversation_ids == ("first",)
    assert second.conversation_ids == ("second",)
    assert privacy.purge_expired(owner, "retention-third", 1).conversation_ids == ()
    assert privacy.purge_expired(owner, "retention-first", 1) == first
