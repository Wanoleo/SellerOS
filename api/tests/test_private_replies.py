from dataclasses import asdict

import pytest
from cryptography.fernet import Fernet

from api.domain.messages import Conversation
from api.domain.models import Actor, DomainError, Role
from api.repo.codec import decode, encode
from api.repo.memory import MemoryRepository
from api.security.sealed_text import SealedTextVault
from api.services.messages import MessageService
from api.tests.test_messages import setup


def test_takeover_reply_and_replay_are_encrypted_but_authorized_reads_work() -> None:
    messages, jobs, repo, owner = setup()
    messages.text_vault = SealedTextVault(Fernet(Fernet.generate_key()))
    current = messages.get_conversation(owner, "conversation")
    paused = messages.set_takeover(
        owner, "pause", current.id, current.version, True, "Seller review"
    )
    text = "Synthetic delivery address: Example Lane; phone 03001234567"
    result = messages.reply_as_human(owner, "reply", current.id, paused.version, text)
    assert result.replies[-1].text == text and result.sales_reply == text
    with repo.transaction(owner.seller_id) as data:
        stored = data.conversations[current.id]
        assert text not in repr(stored) and "03001234567" not in repr(stored)
        assert text not in repr(data.idempotency) and "03001234567" not in repr(
            data.idempotency
        )
        assert decode(Conversation, encode(stored)) == stored
    restarted = MessageService(
        repo,
        jobs,
        clock=messages.clock,
        demo_enabled=True,
        text_vault=messages.text_vault,
    )
    assert (
        restarted.reply_as_human(owner, "reply", current.id, paused.version, text)
        == result
    )
    assert restarted.get_conversation(owner, current.id).replies[-1].text == text
    assert restarted.list_conversations(owner)[0].replies[-1].text == text
    with pytest.raises(DomainError) as changed:
        restarted.reply_as_human(
            owner, "reply", current.id, paused.version, "Changed text"
        )
    assert changed.value.code == "idempotency_conflict"
    repo.seed_member("other", "other-owner", Role.OWNER)
    with pytest.raises(DomainError):
        restarted.get_conversation(
            Actor("other-owner", "other", Role.OWNER), current.id
        )
    assert text not in str([asdict(event) for event in restarted.list_audit(owner)])


def test_encrypted_reply_fails_closed_without_the_right_key() -> None:
    messages, jobs, repo, owner = setup()
    messages.text_vault = SealedTextVault(Fernet(Fernet.generate_key()))
    current = messages.get_conversation(owner, "conversation")
    paused = messages.set_takeover(
        owner, "pause", current.id, current.version, True, "Seller review"
    )
    messages.reply_as_human(
        owner, "reply", current.id, paused.version, "Private synthetic reply"
    )
    for vault in (None, SealedTextVault(Fernet(Fernet.generate_key()))):
        restarted = MessageService(
            repo, jobs, clock=messages.clock, demo_enabled=True, text_vault=vault
        )
        with pytest.raises(DomainError):
            restarted.get_conversation(owner, current.id)
        with repo.transaction(owner.seller_id) as data:
            before = data.conversations[current.id]
        with pytest.raises(DomainError):
            restarted.reply_as_human(
                owner, "cannot-write", current.id, before.version, "Must not be saved"
            )
        with repo.transaction(owner.seller_id) as data:
            assert data.conversations[current.id] == before


def test_private_message_and_reply_exports_decrypt_without_exposing_ciphertext() -> (
    None
):
    from api.schemas import ConversationView
    from api.services.jobs import JobService
    from api.tests.test_backend_owned_features import environment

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
    messages.ingest_text(
        owner, "incoming", current.id, "client", "Synthetic private incoming"
    )
    current = messages.get_conversation(owner, current.id)
    paused = messages.set_takeover(
        owner, "pause", current.id, current.version, True, "Seller review"
    )
    reply = messages.reply_as_human(
        owner, "reply", current.id, paused.version, "Synthetic private outgoing"
    )
    api_result = ConversationView.model_validate(asdict(reply)).model_dump()
    assert "private_text_sealed" not in str(api_result)
    incoming = privacy.export(owner, "messages", conversation_id=current.id)
    outgoing = privacy.export(owner, "conversations")
    assert "Synthetic private incoming" in str(incoming)
    assert "Synthetic private outgoing" in str(outgoing)
    assert "private_text_sealed" not in str(incoming) + str(outgoing)
    assert isinstance(payments.repo, MemoryRepository)
    with payments.repo.transaction(owner.seller_id) as data:
        assert "Synthetic private incoming" not in repr(data.messages)
        assert "Synthetic private outgoing" not in repr(data.conversations)


def test_reply_ciphertext_cannot_be_moved_to_another_conversation() -> None:
    from dataclasses import replace

    messages, _, repo, owner = setup()
    messages.text_vault = SealedTextVault(Fernet(Fernet.generate_key()))
    current = messages.get_conversation(owner, "conversation")
    paused = messages.set_takeover(
        owner, "pause", current.id, current.version, True, "Seller review"
    )
    messages.reply_as_human(
        owner, "reply", current.id, paused.version, "Private synthetic reply"
    )
    other = messages.open_simulated_conversation(
        owner, "open-other", "other-conversation", "other-customer"
    )
    # Corrupted persisted read-model fixture, never an application write path.
    with repo.transaction(owner.seller_id) as data:
        data.conversations[other.id] = replace(
            other, replies=data.conversations[current.id].replies
        )
    with pytest.raises(DomainError) as error:
        messages.get_conversation(owner, other.id)
    assert error.value.code == "invalid_storage"
