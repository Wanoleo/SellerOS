from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from uuid import uuid4

import pytest

from api.domain.jobs import Job, JobKind, JobOutcome, JobStatus
from api.domain.models import Actor, DomainError, Role
from api.repo.base import Repository
from api.repo.firestore import FirestoreRepository
from api.repo.local import emulator_repository
from api.repo.memory import MemoryRepository
from api.services.jobs import JobService
from api.services.messages import MessageService


class Clock:
    def now(self) -> datetime:
        return datetime(2026, 12, 1, 7, tzinfo=UTC)


def environment(storage: str) -> tuple[MessageService, JobService, Actor]:
    sid, clock = "test-" + uuid4().hex, Clock()
    repo: Repository
    if storage == "firestore":
        database = emulator_repository("demo-selleros-local")
        database.client.collection("sellers").document(sid).collection(
            "members"
        ).document("owner").set({"role": "owner"})
        repo = database
    else:
        memory = MemoryRepository()
        memory.seed_member(sid, "owner", Role.OWNER)
        repo = memory
    owner = Actor("owner", sid, Role.OWNER)
    jobs = JobService(repo, clock=clock)
    messages = MessageService(repo, jobs, clock=clock, demo_enabled=True)
    messages.open_simulated_conversation(owner, "open", "conversation", "customer")
    return messages, jobs, owner


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_message_deduplication_restart_and_worker_context(storage: str) -> None:
    messages, _, owner = environment(storage)

    def send(index: int) -> str | None:
        try:
            return messages.ingest_text(
                owner,
                f"request-{index}",
                "conversation",
                "client-one",
                "Mujhe do boxes chahiye",
            ).id
        except DomainError as error:
            assert error.code == "transaction_conflict"
            return None

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = [value for value in pool.map(send, range(8)) if value is not None]
    assert results and len(set(results)) == 1
    repo = messages.repo
    if isinstance(repo, FirestoreRepository):
        repo = FirestoreRepository(repo.client)
    restarted_jobs = JobService(repo, clock=Clock())
    restarted = MessageService(repo, restarted_jobs, clock=Clock(), demo_enabled=True)
    job = restarted.ingest_text(
        owner, "restart", "conversation", "client-one", "Mujhe do boxes chahiye"
    )
    conversation, message = restarted.load_job_message(owner, job)
    assert conversation.version == 2 and message.sequence == 1
    assert job.id == results[0]
    assert repo.run(owner.seller_id, lambda uow: uow.get_queue_size()) == 1

    class Handler:
        def execute(self, job: Job, actor: Actor, idempotency_key: str) -> JobOutcome:
            _, saved = restarted.load_job_message(actor, job)
            return JobOutcome(result_ref=saved.id)

    restarted_jobs.handlers[JobKind.SALES_MESSAGE] = Handler()
    done = restarted_jobs.run_once(owner, job.id, "worker")
    assert done is not None and done.status == JobStatus.SUCCEEDED
    assert repo.run(owner.seller_id, lambda uow: uow.get_queue_size()) == 0
    assert repo.run(owner.seller_id, lambda uow: uow.list_orders(10, None)) == []
    with pytest.raises(DomainError):
        restarted.load_job_message(
            Actor(owner.uid, "other-" + owner.seller_id, Role.OWNER), job
        )


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_message_queue_backpressure_rolls_back_conversation_and_documents(
    storage: str,
) -> None:
    messages, _, owner = environment(storage)
    for i in range(10):
        messages.ingest_text(
            owner, f"key-{i}", "conversation", f"client-{i}", "Synthetic message"
        )
    before = messages.repo.run(
        owner.seller_id, lambda uow: uow.get_conversation("conversation")
    )
    with pytest.raises(DomainError) as error:
        messages.ingest_text(
            owner, "full", "conversation", "overflow", "Must not be stored"
        )
    assert error.value.status == 429
    assert (
        messages.repo.run(
            owner.seller_id, lambda uow: uow.get_conversation("conversation")
        )
        == before
    )
    assert messages.repo.run(owner.seller_id, lambda uow: uow.get_queue_size()) == 10
    events = messages.list_audit(owner, limit=100)
    assert sum(event.action == "message.received" for event in events) == 10
