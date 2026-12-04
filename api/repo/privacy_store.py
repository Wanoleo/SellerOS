"""Explicit tenant erasure adapter; called only after the durable deny fence."""

from dataclasses import fields
from itertools import islice
from typing import TYPE_CHECKING, Protocol

from api.domain.models import DomainError, TenantData, identifier

if TYPE_CHECKING:
    from api.repo.firestore import FirestoreRepository
from api.repo.memory import MemoryRepository

COLLECTIONS = {
    "advisory_requests",
    "voice_assets",
    "retention_plans",
    "customers",
    "products",
    "orders",
    "statement_rows",
    "statement_imports",
    "allocations",
    "approvals",
    "shipments",
    "payment_claims",
    "payment_locks",
    "outbox",
    "runtime",
    "settings",
    "idempotency",
    "audit_log",
    "conversations",
    "message_refs",
    "evidence",
    "evidence_nodes",
    "evidence_edges",
    "investigations",
    "drafts",
    "statement_proposals",
    "receipt_submissions",
    "rate_windows",
    "api_limits",
    "outbox_meta",
    "members",
    "erasure_requests",
}


class ErasureStore(Protocol):
    def erase_batch(self, sid: str, request_id: str, limit: int = 20) -> bool: ...


class MemoryErasureStore:
    def __init__(self, repo: MemoryRepository) -> None:
        self.repo = repo

    def erase_batch(self, sid: str, request_id: str, limit: int = 20) -> bool:
        identifier(sid)
        identifier(request_id)
        with self.repo._lock:
            data = self.repo._tenants.get(sid)
            if data is None or not data.erasure_active:
                raise DomainError("erasure_required", "Erasure fence is required", 409)
            remaining = limit
            for field in fields(TenantData):
                if field.name in {"erasure_active", "erasure_requests"}:
                    continue
                value = getattr(data, field.name)
                if isinstance(value, dict):
                    for key in list(value)[:remaining]:
                        del value[key]
                        remaining -= 1
                elif field.name == "audit":
                    removed = min(remaining, len(data.audit))
                    data.audit = data.audit[removed:]
                    remaining -= removed
                elif (
                    value is not None
                    and field.name.endswith("settings")
                    or field.name == "privacy_policy"
                ):
                    if value is not None and remaining:
                        setattr(data, field.name, None)
                        remaining -= 1
                elif field.name == "queue_size":
                    data.queue_size = 0
                if remaining == 0:
                    return False
            for key in list(data.erasure_requests):
                if key != request_id and remaining:
                    del data.erasure_requests[key]
                    remaining -= 1
            members = [key for key in self.repo._members if key[0] == sid]
            for key in members[:remaining]:
                del self.repo._members[key]
            return len(members) <= remaining


class FirestoreErasureStore:
    def __init__(self, repo: FirestoreRepository) -> None:
        self.repo = repo

    def erase_batch(self, sid: str, request_id: str, limit: int = 20) -> bool:
        root = self.repo.client.collection("sellers").document(identifier(sid))
        identifier(request_id)
        guard = root.collection("runtime").document("erasure").get(timeout=5).to_dict()
        if guard is None or guard.get("active") is not True:
            raise DomainError("erasure_required", "Erasure fence is required", 409)
        collections = list(
            islice(root.collections(page_size=64, timeout=5, retry=None), 65)
        )
        if len(collections) > 64 or any(
            collection.id not in COLLECTIONS for collection in collections
        ):
            raise DomainError(
                "erasure_review", "Unknown collections require reviewed erasure", 503
            )
        batch = self.repo.client.batch()
        removed = 0
        for collection in sorted(collections, key=lambda c: (c.id == "members", c.id)):
            # list_documents includes missing parent documents with subcollections;
            # a normal query silently omits them and could report false completion.
            documents = islice(
                collection.list_documents(page_size=limit + 1, timeout=5, retry=None),
                limit + 1,
            )
            for document in documents:
                if collection.id == "runtime" and document.id == "erasure":
                    continue
                if collection.id == "erasure_requests" and document.id == request_id:
                    continue
                nested = list(
                    islice(document.collections(page_size=2, timeout=5, retry=None), 3)
                )
                if any(
                    child.id != "messages" or collection.id != "conversations"
                    for child in nested
                ):
                    raise DomainError(
                        "erasure_review",
                        "Unknown nested collections require reviewed erasure",
                        503,
                    )
                if collection.id == "conversations":
                    children = list(
                        islice(
                            document.collection("messages").list_documents(
                                page_size=limit - removed, timeout=5, retry=None
                            ),
                            limit - removed,
                        )
                    )
                    for child in children:
                        # Firestore document deletion never recursively removes
                        # descendants. Preserve unexpected data for reviewed cleanup.
                        if (
                            next(
                                child.collections(page_size=1, timeout=5, retry=None),
                                None,
                            )
                            is not None
                        ):
                            raise DomainError(
                                "erasure_review",
                                "Unknown message descendants require reviewed erasure",
                                503,
                            )
                        batch.delete(child)
                        removed += 1
                    if children:
                        if removed >= limit:
                            batch.commit(timeout=5, retry=None)
                            return False
                        continue
                batch.delete(document)
                removed += 1
                if removed >= limit:
                    batch.commit(timeout=5, retry=None)
                    return False
        if removed:
            batch.commit(timeout=5, retry=None)
            return False
        # Remove any tenant profile fields on the parent too. Firestore preserves
        # our subordinate deny fence/minimal receipt when the parent is deleted.
        root.delete(timeout=5, retry=None)
        # Minimal requester-HMAC erasure receipt and deny fence remain; no customer data.
        return True
