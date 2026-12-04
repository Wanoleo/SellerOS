import pytest

from api.domain.models import Actor, DomainError, Role
from api.integration.test_message_ingestion_integration import environment


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_conversation_and_message_pagination_repository_parity(storage: str) -> None:
    messages, jobs, owner = environment(storage)
    messages.open_simulated_conversation(
        owner, "open-second", "second-conversation", "second-customer"
    )
    accepted = [
        messages.ingest_text(
            owner, f"request-{i}", "conversation", f"client-{i}", f"Synthetic {i}"
        )
        for i in range(5)
    ]
    conversations = messages.list_conversations(owner, limit=1)
    assert [item.id for item in conversations] == ["conversation"]
    assert (
        messages.list_conversations(owner, cursor=conversations[0].id)[0].id
        == "second-conversation"
    )
    first = messages.list_messages(owner, "conversation", limit=2)
    second = messages.list_messages(owner, "conversation", limit=2, cursor=first[-1].id)
    third = messages.list_messages(owner, "conversation", limit=2, cursor=second[-1].id)
    assert [message.sequence for message in first + second + third] == [1, 2, 3, 4, 5]
    assert [message.run_id for message in first + second + third] == [
        job.id for job in accepted
    ]
    assert messages.list_messages(owner, "conversation", cursor=third[-1].id) == []
    with pytest.raises(DomainError) as wrong_cursor:
        messages.list_messages(owner, "second-conversation", cursor=first[0].id)
    assert wrong_cursor.value.status == 422
    with pytest.raises(DomainError):
        messages.list_messages(
            Actor(owner.uid, "other-" + owner.seller_id, Role.OWNER), "conversation"
        )
    assert jobs.get_job(owner, accepted[0].id).target_id == first[0].id
