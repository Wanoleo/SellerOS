from collections.abc import Callable
from unittest.mock import patch
from uuid import uuid4

import pytest

from api.domain.models import Actor, DomainError, PaymentMode
from api.integration.test_payment_ledger_integration import environment
from api.repo.base import UnitOfWork
from api.repo.local import emulator_repository
from api.repo.privacy_store import FirestoreErasureStore
from api.services.jobs import JobService
from api.services.messages import MessageService


@pytest.mark.parametrize("storage", ["memory", "firestore"])
@pytest.mark.parametrize("with_conversation", [False, True])
def test_committed_action_hashes_include_derived_graph_changes(
    storage: str, with_conversation: bool
) -> None:
    payments, repo, owner, pid = environment(storage)
    if with_conversation:
        MessageService(
            repo, JobService(repo), demo_enabled=True
        ).open_simulated_conversation(owner, "open", "conversation", "customer")
    original = payments._audit
    hashes: list[tuple[str, str]] = []

    def capture(uow: UnitOfWork, actor: Actor, action: str, target: str) -> None:
        with patch.object(uow, "append_audit", wraps=uow.append_audit) as appended:
            original(uow, actor, action, target)
        record = appended.call_args.args[0]
        assert (record.before_hash, record.after_hash) == uow.audit_hashes()
        hashes.append((record.before_hash, record.after_hash))

    original_run = repo.run

    def checked_run[T](sid: str, work: Callable[[UnitOfWork], T]) -> T:
        def checked(uow: UnitOfWork) -> T:
            result = work(uow)
            assert hashes[-1] == uow.audit_hashes()
            return result

        return original_run(sid, checked)

    with (
        patch.object(payments, "_audit", side_effect=capture),
        patch.object(repo, "run", side_effect=checked_run),
    ):
        payments.confirm_order(
            owner,
            "audit-coverage",
            "customer",
            [(pid, 1)],
            PaymentMode.COD,
            conversation_id="conversation" if with_conversation else None,
        )


@pytest.mark.parametrize("missing_parent", [False, True])
def test_erasure_finds_messages_even_when_the_conversation_parent_is_missing(
    missing_parent: bool,
) -> None:
    repo = emulator_repository("demo-selleros-local")
    sid = "test-" + uuid4().hex
    root = repo.client.collection("sellers").document(sid)
    root.set({"display_name": "Synthetic tenant profile"})
    root.collection("runtime").document("erasure").set({"active": True})
    conversation = root.collection("conversations").document("conversation")
    if not missing_parent:
        conversation.set({"synthetic": True})
    message = conversation.collection("messages").document("message")
    message.set({"text": "Synthetic private content"})
    other = (
        repo.client.collection("sellers")
        .document("other-" + sid)
        .collection("conversations")
        .document("conversation")
        .collection("messages")
        .document("message")
    )
    other.set({"text": "Other synthetic tenant"})
    eraser = FirestoreErasureStore(repo)
    try:
        for _ in range(10):
            if eraser.erase_batch(sid, "request"):
                break
        else:
            raise AssertionError("Erasure did not finish")
        assert not message.get(timeout=5).exists
        assert not root.get(timeout=5).exists
        assert other.get(timeout=5).exists
    finally:
        repo.client.close()


@pytest.mark.parametrize("missing_message", [False, True])
def test_erasure_refuses_to_orphan_unknown_descendants_of_messages(
    missing_message: bool,
) -> None:
    repo = emulator_repository("demo-selleros-local")
    sid = "test-" + uuid4().hex
    root = repo.client.collection("sellers").document(sid)
    root.collection("runtime").document("erasure").set({"active": True})
    conversation = root.collection("conversations").document("conversation")
    conversation.set({"synthetic": True})
    message = conversation.collection("messages").document("message")
    if not missing_message:
        message.set({"text": "Synthetic private content"})
    child = message.collection("unknown_private_collection").document("child")
    child.set({"synthetic": True})
    try:
        with pytest.raises(DomainError) as caught:
            for _ in range(10):
                if FirestoreErasureStore(repo).erase_batch(sid, "request"):
                    break
        assert caught.value.code == "erasure_review"
        assert child.get(timeout=5).exists
        assert conversation.get(timeout=5).exists
    finally:
        repo.client.close()
