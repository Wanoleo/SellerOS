"""Worker fencing propagated to all transactional business mutations."""

from contextvars import ContextVar
from datetime import datetime

from api.domain.jobs import JobFence, JobStatus
from api.domain.models import Actor, DomainError
from api.repo.base import UnitOfWork

current_fence: ContextVar[JobFence | None] = ContextVar(
    "selleros_job_fence", default=None
)


def check_execution(actor: Actor, uow: UnitOfWork, now: datetime) -> None:
    fence = current_fence.get()
    if fence is None:
        return
    if fence.seller_id != actor.seller_id:
        raise DomainError("job_fenced", "Worker cannot change tenant", 403)
    job = uow.get_job(fence.job_id)
    if (
        job is None
        or job.requested_by != actor.uid
        or job.status != JobStatus.RUNNING
        or job.lease_token != fence.lease_token
        or job.lease_until is None
        or job.lease_until <= now
        or job.deadline <= now
    ):
        raise DomainError("job_fenced", "Job cancelled, expired or reassigned", 409)
