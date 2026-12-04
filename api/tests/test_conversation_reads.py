from dataclasses import replace
from functools import partial

import pytest

from api.domain.models import Actor, DomainError, Role
from api.tests.test_messages import setup


def test_conversation_and_message_pages_are_ordered_and_bounded() -> None:
    messages, _, repo, owner = setup()
    messages.open_simulated_conversation(
        owner, "second", "second-conversation", "other-customer"
    )
    for i in range(3):
        messages.ingest_text(
            owner, f"request-{i}", "conversation", f"client-{i}", f"Message {i}"
        )
    conversations = messages.list_conversations(owner, limit=1)
    assert conversations[0].id == "conversation"
    assert (
        messages.list_conversations(owner, cursor=conversations[0].id)[0].id
        == "second-conversation"
    )
    first = messages.list_messages(owner, "conversation", limit=2)
    assert [message.sequence for message in first] == [1, 2]
    second = messages.list_messages(owner, "conversation", limit=2, cursor=first[-1].id)
    assert [message.sequence for message in second] == [3]
    assert messages.list_messages(owner, "conversation", cursor=second[-1].id) == []
    assert messages.get_conversation(owner, "conversation").version == 4
    with repo.transaction("seller") as data:
        assert len(data.audit) == 8  # two opens plus job/message entries per message


@pytest.mark.parametrize("limit", [0, 101, True])
def test_invalid_read_limits_are_rejected(limit: int) -> None:
    messages, _, _, owner = setup()
    with pytest.raises(DomainError):
        messages.list_conversations(owner, limit=limit)
    with pytest.raises(DomainError):
        messages.list_messages(owner, "conversation", limit=limit)


def test_scoped_cursor_never_loads_another_conversations_message() -> None:
    messages, _, _, owner = setup()
    messages.open_simulated_conversation(
        owner, "second", "second-conversation", "other-customer"
    )
    job = messages.ingest_text(
        owner, "request", "conversation", "client", "Private to first conversation"
    )
    with pytest.raises(DomainError) as cursor:
        messages.list_messages(owner, "second-conversation", cursor=job.target_id)
    assert cursor.value.code == "invalid_cursor" and cursor.value.status == 422
    for cid in ("missing", "../conversation"):
        with pytest.raises(DomainError):
            messages.get_conversation(owner, cid)


def test_cross_tenant_and_forged_role_reads_fail_without_data() -> None:
    messages, jobs, _, owner = setup()
    job = messages.ingest_text(owner, "request", "conversation", "client", "Hello")
    for actor in (
        Actor(owner.uid, "other", Role.OWNER),
        Actor("staff", "seller", Role.OWNER),
    ):
        for read in (
            partial(messages.list_conversations, actor),
            partial(messages.get_conversation, actor, "conversation"),
            partial(messages.list_messages, actor, "conversation"),
            partial(jobs.get_job, actor, job.id),
        ):
            with pytest.raises(DomainError) as error:
                read()
            assert error.value.status in (403, 404)


def test_message_query_rejects_corrupt_sequence_and_allows_paused_intake_reads() -> (
    None
):
    messages, _, repo, owner = setup()
    job = messages.ingest_text(owner, "request", "conversation", "client", "Hello")
    messages.demo_enabled = False
    assert messages.list_messages(owner, "conversation")[0].text == "Hello"
    with repo.transaction("seller") as data:
        message = data.messages["conversation", job.target_id]
        data.messages["conversation", job.target_id] = replace(message, sequence=10)
    with pytest.raises(DomainError) as corrupt:
        messages.list_messages(owner, "conversation")
    assert corrupt.value.status == 503


def test_job_status_projection_excludes_leases_workers_and_customer_text() -> None:
    from api.http import get_job_status
    from api.schemas import JobStatusView

    messages, jobs, repo, owner = setup()
    job = messages.ingest_text(
        owner, "request", "conversation", "client", "Synthetic private message"
    )
    leased = jobs.lease(owner, job.id, "private-worker")
    assert leased is not None and leased.lease_token is not None
    with repo.transaction("seller") as data:
        before_audit = data.audit
    public = JobStatusView.model_validate(
        get_job_status(job.id, owner, jobs)
    ).model_dump(mode="json")
    assert public["status"] == "running" and public["attempts"] == 1
    assert (
        not {"lease_token", "lease_owner", "requested_by", "target_id", "text"}
        & public.keys()
    )
    assert leased.lease_token not in str(public)
    assert "Synthetic private message" not in str(public)
    with repo.transaction("seller") as data:
        assert data.audit == before_audit
