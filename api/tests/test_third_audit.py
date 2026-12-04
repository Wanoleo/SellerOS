from collections.abc import Callable
from unittest.mock import patch

import pytest

from api.demo import synthetic_receipt
from api.domain.jobs import Job, JobKind, JobOutcome, JobStatus
from api.domain.models import Actor, DomainError, PaymentMode
from api.repo.base import UnitOfWork
from api.security.evidence_storage import MemoryEvidenceStorage
from api.services.jobs import JobService
from api.services.messages import MessageService
from api.services.voice import VoiceService
from api.tests.test_backend_owned_features import environment
from api.tests.test_jobs import Success
from api.tests.test_jobs import setup as job_environment
from api.tests.test_payments import setup as payment_environment
from api.tests.test_voice import wav
from api.worker import tick


@pytest.mark.parametrize("kind", ["image", "voice"])
def test_retention_cannot_be_undone_by_a_late_pending_upload(kind: str) -> None:
    payments, images, _, privacy, owner, clock = environment()
    storage = images.storage
    assert isinstance(storage, MemoryEvidenceStorage)
    jobs = JobService(payments.repo, clock=clock)
    messages = MessageService(payments.repo, jobs, clock=clock, demo_enabled=True)
    messages.open_simulated_conversation(owner, "open", "conversation", "customer")
    voice = VoiceService(payments.repo, storage, clock)

    def upload() -> object:
        if kind == "image":
            return images.upload(
                owner, "upload", synthetic_receipt("private"), "image/png"
            )
        return voice.upload(owner, "upload", "conversation", wav(), "audio/wav")

    storage.fail_writes = True
    with pytest.raises(DomainError):
        upload()
    storage.fail_writes = False
    clock.advance(31 * 86400)
    method = "put" if kind == "image" else "put_voice"
    original = getattr(storage, method)

    def delayed_write(sid: str, asset_id: str, data: bytes) -> None:
        # Interleave maintenance after pending metadata was read but before the
        # in-flight create-only object write reaches storage.
        purged = privacy.purge_expired(owner, "purge", 1)
        assert purged.status == "complete"
        original(sid, asset_id, data)

    with (
        patch.object(storage, method, side_effect=delayed_write),
        pytest.raises(DomainError),
    ):
        upload()
    assert all(
        payload == b""
        for (sid, _), payload in storage.objects.items()
        if sid == owner.seller_id
    )


def test_worker_expires_jobs_even_when_their_handler_is_not_installed() -> None:
    jobs, payments, repo, owner, clock, claim = job_environment()
    jobs.handlers.clear()
    job = jobs.enqueue_reinvestigation(owner, "enqueue", claim, 1)
    tick(jobs, payments, owner)
    assert jobs.get_job(owner, job.id).status == JobStatus.QUEUED
    assert jobs.get_job(owner, job.id).attempts == 0
    clock.advance(121)
    tick(jobs, payments, owner)
    expired = jobs.get_job(owner, job.id)
    assert (
        expired.status == JobStatus.FAILED and expired.error_code == "deadline_exceeded"
    )
    assert repo.run(owner.seller_id, lambda uow: uow.get_queue_size()) == 0


@pytest.mark.parametrize(
    "code,retry", [("storage_unavailable", True), ("invalid_storage", False)]
)
def test_worker_retries_transient_storage_outages_but_not_integrity_failures(
    code: str, retry: bool
) -> None:
    jobs, _, _, owner, clock, claim = job_environment()

    class Unavailable:
        def execute(self, job: Job, actor: Actor, idempotency_key: str) -> JobOutcome:
            raise DomainError(code, "Synthetic storage failure", 503)

    jobs.handlers[JobKind.INVESTIGATE_CLAIM] = Unavailable()
    job = jobs.enqueue_reinvestigation(owner, "enqueue", claim, 1)
    result = jobs.run_once(owner, job.id, "worker")
    assert result is not None
    assert result.status == (JobStatus.QUEUED if retry else JobStatus.FAILED)
    if retry:
        jobs.handlers[JobKind.INVESTIGATE_CLAIM] = Success()
        clock.advance(3)
        recovered = jobs.run_once(owner, job.id, "worker")
        assert recovered is not None and recovered.status == JobStatus.SUCCEEDED
        assert recovered.attempts == 2


def test_confirm_order_hash_covers_its_conversation_links() -> None:
    payments, repo, owner, product = payment_environment()
    messages = MessageService(repo, JobService(repo), demo_enabled=True)
    messages.open_simulated_conversation(owner, "open", "conversation", "customer")
    original = repo.run
    hashes: list[tuple[str, str]] = []

    def checked_run[T](sid: str, work: Callable[[UnitOfWork], T]) -> T:
        def checked(uow: UnitOfWork) -> T:
            result = work(uow)
            hashes.append(uow.audit_hashes())
            return result

        return original(sid, checked)

    with patch.object(repo, "run", side_effect=checked_run):
        order = payments.confirm_order(
            owner,
            "order",
            "customer",
            [(product, 1)],
            PaymentMode.COD,
            conversation_id="conversation",
        )
    event = next(
        event
        for event in payments.list_audit(owner)
        if event.action == "order.confirmed" and event.target_id == order.id
    )
    assert len(hashes) == 1
    assert (event.before_hash, event.after_hash) == hashes[0]
