from dataclasses import replace
from datetime import UTC, datetime

import pytest
from cryptography.fernet import Fernet

from api.domain.messages import Conversation, ConversationReply
from api.domain.models import DomainError
from api.security.reply_migration import (
    ConversationSnapshot,
    prepare_reply_encryption,
)
from api.security.sealed_text import SealedTextVault
from api.services.messages import MessageService
from api.tests.test_messages import setup


def snapshots() -> tuple[ConversationSnapshot, ...]:
    now = datetime(2026, 12, 4, tzinfo=UTC)
    reply = ConversationReply("reply", "Synthetic private note", "human", now, "reply")
    current = Conversation(
        "conversation",
        "customer",
        now,
        version=3,
        replies=(reply,),
        sales_reply=reply.text,
        human_takeover=True,
    )
    return (
        ConversationSnapshot("seller", "conversation", current),
        ConversationSnapshot("seller", "replay", current, replay=True),
    )


def test_read_only_plan_seals_legacy_copies_and_preserves_identity_and_versions() -> (
    None
):
    source = snapshots()
    vault = SealedTextVault(Fernet(Fernet.generate_key()))
    plan = prepare_reply_encryption("seller", source, vault)
    assert plan.legacy_replies == 2 and len(plan.replacements) == 2
    assert source[0].conversation.replies[-1].text == "Synthetic private note"
    assert "Synthetic private note" not in repr(plan)
    _, jobs, repo, owner = setup()
    reader = MessageService(repo, jobs, text_vault=vault, demo_enabled=True)
    for original, replacement in zip(source, plan.replacements, strict=True):
        candidate = replacement.conversation
        assert candidate.version == original.conversation.version
        assert candidate.ts == original.conversation.ts
        assert candidate.replies[-1].id == "reply"
        assert candidate.replies[-1].private_text_sealed is not None
        assert candidate.sales_reply == "Encrypted seller reply"
        assert "Synthetic private note" not in repr(candidate)
        assert reader._display_conversation(owner, candidate) == original.conversation
    assert (
        prepare_reply_encryption("seller", plan.replacements, vault).replacements == ()
    )


def test_plan_requires_same_tenant_and_consistent_reply_binding() -> None:
    source = snapshots()
    vault = SealedTextVault(Fernet(Fernet.generate_key()))
    with pytest.raises(DomainError) as cross_tenant:
        prepare_reply_encryption(
            "seller", (replace(source[0], seller_id="other"),), vault
        )
    assert cross_tenant.value.code == "migration_scope"
    moved = replace(source[1].conversation, customer_id="other-customer")
    with pytest.raises(DomainError):
        prepare_reply_encryption(
            "seller", (source[0], replace(source[1], conversation=moved)), vault
        )
    changed_reply = replace(
        source[1].conversation.replies[0], text="Changed private note"
    )
    changed = replace(
        source[1].conversation, replies=(changed_reply,), sales_reply=changed_reply.text
    )
    with pytest.raises(DomainError):
        prepare_reply_encryption(
            "seller", (source[0], replace(source[1], conversation=changed)), vault
        )


def test_plan_refuses_to_restore_content_from_pre_retention_replays() -> None:
    from api.domain.messages import retire_conversation_text

    source = snapshots()
    retired = retire_conversation_text(
        source[0].conversation, source[0].conversation.ts
    )
    vault = SealedTextVault(Fernet(Fernet.generate_key()))
    with pytest.raises(DomainError) as error:
        prepare_reply_encryption(
            "seller", (replace(source[0], conversation=retired), source[1]), vault
        )
    assert error.value.code == "migration_review"


def test_plan_refuses_wrong_keys_or_unbound_latest_reply_without_partial_result() -> (
    None
):
    source = snapshots()
    vault = SealedTextVault(Fernet(Fernet.generate_key()))
    encrypted = prepare_reply_encryption("seller", source, vault).replacements
    with pytest.raises(DomainError):
        prepare_reply_encryption(
            "seller", encrypted, SealedTextVault(Fernet(Fernet.generate_key()))
        )
    unbound = replace(source[0].conversation, sales_reply="Unbound private text")
    with pytest.raises(DomainError) as error:
        prepare_reply_encryption(
            "seller", (replace(source[0], conversation=unbound),), vault
        )
    assert error.value.code == "migration_review"


def test_plan_is_bounded_and_rejects_duplicate_records_or_missing_live_history() -> (
    None
):
    source = snapshots()
    vault = SealedTextVault(Fernet(Fernet.generate_key()))
    for invalid in ((source[0], source[0]), (source[1],), source * 51):
        with pytest.raises(DomainError):
            prepare_reply_encryption("seller", invalid, vault)


def test_tombstones_and_agent_replies_are_preserved_and_plan_contains_no_writer() -> (
    None
):
    from api.domain.messages import retire_conversation_text

    source = snapshots()[0]
    vault = SealedTextVault(Fernet(Fernet.generate_key()))
    retired = retire_conversation_text(source.conversation, source.conversation.ts)
    assert (
        prepare_reply_encryption(
            "seller", (replace(source, conversation=retired),), vault
        ).replacements
        == ()
    )
    agent = replace(source.conversation.replies[-1], source="agent")
    current = replace(source.conversation, replies=(agent,))
    plan = prepare_reply_encryption(
        "seller", (replace(source, conversation=current),), vault
    )
    assert plan.read_only and plan.legacy_replies == 0 and plan.replacements == ()


def test_one_hundred_replay_boundary_preserves_all_legacy_copies() -> None:
    source = snapshots()
    batch = (source[0],) + tuple(
        replace(source[1], record_id=f"replay-{index}") for index in range(100)
    )
    vault = SealedTextVault(Fernet(Fernet.generate_key()))
    plan = prepare_reply_encryption("seller", batch, vault)
    assert plan.legacy_replies == 101 and len(plan.replacements) == 101
    assert all(
        item.conversation.replies[-1].private_text_sealed is not None
        for item in plan.replacements
    )
