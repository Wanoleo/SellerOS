"""Durable authenticated quotas and bounded process-local admission controls."""

import hashlib
import hmac
import secrets
import time
from collections import OrderedDict, deque
from collections.abc import Callable
from threading import Lock

from api.domain.limits import RateWindow
from api.domain.models import Actor, DomainError, integer
from api.interfaces import Clock, SystemClock
from api.repo.base import Repository, UnitOfWork

_QUOTA_GATES = tuple(Lock() for _ in range(64))


class ApiLimits:
    def __init__(
        self,
        repo: Repository,
        *,
        clock: Clock | None = None,
        user_reads: int = 120,
        user_writes: int = 30,
        tenant_requests: int = 600,
        user_uploads: int = 10,
    ) -> None:
        for value in (user_reads, user_writes, tenant_requests, user_uploads):
            integer(value, minimum=1)
        self.repo, self.clock = repo, clock or SystemClock()
        self.user_reads, self.user_writes = user_reads, user_writes
        self.tenant_requests = tenant_requests
        self.user_uploads = user_uploads

    def consume(self, actor: Actor, *, write: bool, upload: bool = False) -> None:
        now = self.clock.now()
        if now.utcoffset() is None:
            raise DomainError("quota_unavailable", "Quota clock unavailable", 503)
        bucket = int(now.timestamp()) // 60
        kind = "write" if write else "read"
        key = "user_" + kind + "_" + hashlib.sha256(actor.uid.encode()).hexdigest()

        def reserve(uow: UnitOfWork) -> None:
            if uow.member_role(actor.uid) != actor.role:
                raise DomainError("not_found", "Seller not found", 404)
            windows: list[RateWindow] = []
            budgets = [
                (key, self.user_writes if write else self.user_reads),
                ("tenant_all", self.tenant_requests),
            ]
            if upload:
                budgets.append(
                    (
                        "user_upload_" + hashlib.sha256(actor.uid.encode()).hexdigest(),
                        self.user_uploads,
                    )
                )
            for identity, maximum in budgets:
                old = uow.get_rate_window(identity)
                effective = max(bucket, old.bucket) if old else bucket
                count = old.count if old and old.bucket == effective else 0
                if count >= maximum:
                    raise DomainError("rate_limited", "Request quota exceeded", 429)
                windows.append(
                    RateWindow(
                        identity, effective, count + 1, old.version + 1 if old else 1
                    )
                )
            for window in windows:
                uow.put_rate_window(window)

        # A first-load burst can race to create the same durable counter. Retry
        # only an explicitly aborted/conflicting quota transaction; business
        # operations have not started and no quota allocation was committed.
        # Coalesce contention from concurrent requests in this process. Stripes
        # bound memory, hold no tenant identifiers, and apply across ApiLimits
        # instances. Firestore transactions remain authoritative across replicas.
        stripe = int.from_bytes(
            hashlib.sha256(actor.seller_id.encode()).digest()[:2]
        ) % len(_QUOTA_GATES)
        gate = _QUOTA_GATES[stripe]
        if not gate.acquire(timeout=5):
            raise DomainError("quota_unavailable", "Quota reservation is busy", 503)
        try:
            for attempt in range(3):
                try:
                    self.repo.run(actor.seller_id, reserve)
                    return
                except DomainError as exc:
                    if exc.code != "transaction_conflict":
                        raise
                    if attempt < 2:
                        time.sleep(0.05 * (2**attempt) + secrets.randbelow(25) / 1000)
                        continue
                    raise DomainError(
                        "quota_unavailable", "Quota temporarily unavailable", 503
                    ) from exc
        finally:
            gate.release()


class SlidingWindowLimiter:
    def __init__(
        self,
        *,
        limit: int = 120,
        max_keys: int = 4096,
        now: Callable[[], float] = time.monotonic,
    ) -> None:
        integer(limit, minimum=1)
        integer(max_keys, minimum=1)
        self.limit, self.max_keys, self.now = limit, max_keys, now
        self._key = secrets.token_bytes(32)
        self._windows: OrderedDict[bytes, deque[float]] = OrderedDict()
        self._lock = Lock()

    @property
    def key_count(self) -> int:
        with self._lock:
            return len(self._windows)

    def consume(self, identity: str) -> None:
        key = hmac.digest(self._key, identity.encode(), "sha256")
        with self._lock:
            now = self.now()
            # Ordered by last accepted request: expired keys are a prefix.
            while self._windows:
                oldest = next(iter(self._windows.values()))
                if oldest[-1] > now - 60:
                    break
                self._windows.popitem(last=False)
            window = self._windows.get(key)
            if window is None:
                if len(self._windows) >= self.max_keys:
                    raise DomainError(
                        "admission_unavailable", "Admission capacity exceeded", 503
                    )
                window = deque()
                self._windows[key] = window
            while window and window[0] <= now - 60:
                window.popleft()
            if len(window) >= self.limit:
                raise DomainError("rate_limited", "Request quota exceeded", 429)
            window.append(now)
            self._windows.move_to_end(key)


class BodyAccumulator:
    def __init__(self, *, max_bytes: int, max_chunks: int = 4096) -> None:
        integer(max_bytes, minimum=1)
        integer(max_chunks, minimum=1)
        self.max_bytes, self.max_chunks = max_bytes, max_chunks
        self.size, self.chunks = 0, 0
        self._body = bytearray()

    def feed(self, chunk: bytes) -> None:
        if self.size + len(chunk) > self.max_bytes or self.chunks >= self.max_chunks:
            raise DomainError("request_too_large", "Request body limit exceeded", 413)
        self.chunks += 1
        self.size += len(chunk)
        self._body.extend(chunk)

    def finish(self, declared: int | None) -> bytes:
        if declared is not None and declared != self.size:
            raise DomainError("malformed_body", "Request length mismatch", 400)
        return bytes(self._body)
