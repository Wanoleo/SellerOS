"""Document-scoped Firestore transactions. No cloud client is created on import."""

from collections.abc import Callable
from dataclasses import replace
from datetime import UTC, datetime
from typing import Any, cast

from google.api_core.exceptions import (
    Aborted,
    AlreadyExists,
    GoogleAPICallError,
    RetryError,
)
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from api.domain.advisory import AdvisoryRequest, check_advisory_update
from api.domain.audit import state_hashes
from api.domain.backend import (
    BusinessSettings,
    ClarificationDraft,
    Investigation,
    ReceiptSubmission,
    StatementProposal,
    check_submission_update,
)
from api.domain.customers import CustomerProfile
from api.domain.evidence import Evidence, check_evidence_update
from api.domain.graph import GraphEdge, GraphNode
from api.domain.jobs import MAX_PENDING, Job, JobStatus, check_job_update
from api.domain.limits import RateWindow, check_window_update
from api.domain.messages import (
    Conversation,
    Message,
    MessageRef,
    check_conversation_update,
    retire_conversation_text,
)
from api.domain.models import (
    Allocation,
    Approval,
    AuditEvent,
    DomainError,
    Membership,
    Order,
    Product,
    Role,
    StatementImport,
    StatementRow,
    TenantData,
    identifier,
    integer,
)
from api.domain.payments import PaymentClaim
from api.domain.privacy import ErasureRequest, PrivacyPolicy, RetentionPlan
from api.domain.reservations import ReservationSettings, expiry_eligible, utc
from api.domain.voice import VoiceAsset, check_voice_update
from api.repo.base import UnitOfWork
from api.repo.codec import Record, decode, decode_result, encode, encode_result

MAX_READS = 400
MAX_WRITES = 400
MAX_MATCHES = 100


class FirestoreRepository:
    def __init__(self, client: Any) -> None:
        self.client = client

    def member_role(self, seller_id: str, uid: str) -> Role | None:
        return self.run(seller_id, lambda uow: uow.member_role(uid))

    def run[T](self, seller_id: str, work: Callable[[UnitOfWork], T]) -> T:
        root = self.client.collection("sellers").document(identifier(seller_id))

        @firestore.transactional
        def execute(transaction: Any) -> T:
            uow = FirestoreUnitOfWork(root, transaction)
            result = work(uow)
            # All reads, including authorization, precede all physical writes.
            uow.flush()
            return result

        try:
            return cast(T, execute(self.client.transaction(max_attempts=5)))
        except (Aborted, AlreadyExists) as exc:
            raise DomainError(
                "transaction_conflict", "Concurrent update; retry safely", 409
            ) from exc
        except (GoogleAPICallError, RetryError) as exc:
            raise DomainError(
                "database_unavailable", "Database temporarily unavailable", 503
            ) from exc
        except ValueError as exc:
            # The SDK wraps exhausted transaction conflicts in ValueError.
            if isinstance(exc.__cause__, Aborted):
                raise DomainError(
                    "transaction_conflict", "Concurrent update; retry safely", 409
                ) from exc
            raise


class FirestoreUnitOfWork:
    def get_advisory(self, aid: str) -> AdvisoryRequest | None:
        return self._read("advisory_requests", aid, AdvisoryRequest)

    def put_advisory(self, record: AdvisoryRequest) -> None:
        check_advisory_update(self.get_advisory(record.id), record)
        self._put("advisory_requests", record)

    def list_advisories(
        self, limit: int, cursor: str | None = None
    ) -> list[AdvisoryRequest]:
        return [
            decode(AdvisoryRequest, raw)
            for raw in self._query("advisory_requests", limit=limit, cursor=cursor)
        ]

    def get_voice(self, vid: str) -> VoiceAsset | None:
        return self._read("voice_assets", vid, VoiceAsset)

    def list_voice_candidates(self) -> list[VoiceAsset]:
        return [
            decode(VoiceAsset, raw)
            for raw in self._query("voice_assets", overflow=True)
        ]

    def put_voice(self, record: VoiceAsset) -> None:
        check_voice_update(self.get_voice(record.id), record)
        self._put("voice_assets", record)

    def get_retention_plan(self, rid: str) -> RetentionPlan | None:
        return self._read("retention_plans", rid, RetentionPlan)

    def put_retention_plan(self, record: RetentionPlan) -> None:
        self._put("retention_plans", record)

    def submissions_for_evidence(self, eid: str) -> list[ReceiptSubmission]:
        identifier(eid)
        return [
            decode(ReceiptSubmission, raw)
            for raw in self._query(
                "receipt_submissions", filters=(("evidence_id", eid),), overflow=True
            )
        ]

    def get_privacy_policy(self) -> PrivacyPolicy | None:
        return self._read("settings", "privacy", PrivacyPolicy)

    def put_privacy_policy(self, record: PrivacyPolicy) -> None:
        self._put("settings", record)

    def get_erasure_request(self, rid: str) -> ErasureRequest | None:
        return self._read("erasure_requests", rid, ErasureRequest)

    def put_erasure_request(self, record: ErasureRequest) -> None:
        self._put("erasure_requests", record)

    def activate_erasure(self) -> None:
        self._stage("runtime", "erasure", {"active": True})

    def export_records(
        self, collection: str, limit: int, cursor: str | None
    ) -> list[dict[str, object]]:
        from api.services.privacy import EXPORT_COLLECTIONS

        if collection not in EXPORT_COLLECTIONS or collection == "messages":
            raise DomainError(
                "invalid_export",
                "Select a supported collection or conversation messages",
                422,
            )
        return self._query(collection, limit=limit, cursor=cursor)

    def expired_evidence(self, before: datetime, limit: int) -> list[Evidence]:
        return [
            decode(Evidence, raw)
            for raw in self._query(
                "evidence", before=("received_at", before), limit=limit
            )
        ]

    def delete_private_record(self, collection: str, key: str) -> None:
        if collection not in {
            "evidence",
            "message_refs",
            "voice_assets",
            "advisory_requests",
        } and not (
            collection.startswith("conversations/")
            and collection.endswith("/messages")
            and len(collection.split("/")) == 3
        ):
            raise DomainError(
                "invalid_erasure", "Only private evidence can be purged here", 422
            )
        self._get(collection, identifier(key))
        self.deletes.add((collection, key))
        if len(self.deletes) + len(self.pending) > MAX_WRITES:
            raise DomainError("workload_limit", "Transaction write limit exceeded", 503)

    def retire_conversation_content(self, cid: str, before: datetime) -> None:
        current = self.get_conversation(identifier(cid))
        if current is None:
            return
        # Query before staging any replay writes; all access stays under this seller.
        try:
            replays = self._query(
                "idempotency",
                filters=(("result.kind", "conversation"), ("result.value.id", cid)),
                limit=100,
                overflow=True,
                include_document_id=True,
            )
        except DomainError as exc:
            if exc.code == "workload_limit":
                raise DomainError(
                    "retention_limit",
                    "Conversation replay cleanup requires scoped operator review",
                    503,
                ) from exc
            raise
        retired = retire_conversation_text(current, before)
        if retired != current:
            self._put("conversations", retired)
        for raw in replays:
            result = decode_result(raw["result"])
            if not isinstance(result, Conversation) or result.id != cid:
                raise DomainError(
                    "invalid_storage",
                    "Conversation replay binding requires review",
                    503,
                )
            replacement = retire_conversation_text(
                result, before, advance_version=False
            )
            if replacement != result:
                self._stage(
                    "idempotency",
                    identifier(raw["id"]),
                    {"digest": raw["digest"], "result": encode_result(replacement)},
                )

    def get_customer(self, cid: str) -> CustomerProfile | None:
        return self._read("customers", cid, CustomerProfile)

    def put_customer(self, record: CustomerProfile) -> None:
        self._put("customers", record)

    def list_customers(self, limit: int, cursor: str | None) -> list[CustomerProfile]:
        return [
            decode(CustomerProfile, raw)
            for raw in self._query("customers", limit=limit, cursor=cursor)
        ]

    def audit_hashes(self) -> tuple[str, str]:
        # Only already-read/staged documents: no scans or extra network calls.
        return state_hashes(
            self.cache, self.pending | {key: None for key in self.deletes}
        )

    def get_receipt_submission(self, key: str) -> ReceiptSubmission | None:
        return self._read("receipt_submissions", key, ReceiptSubmission)

    def put_receipt_submission(self, record: ReceiptSubmission) -> None:
        check_submission_update(self.get_receipt_submission(record.id), record)
        self._put("receipt_submissions", record)

    def get_business_settings(self) -> BusinessSettings | None:
        return self._read("settings", "business", BusinessSettings)

    def put_business_settings(self, record: BusinessSettings) -> None:
        self._put("settings", record)

    def get_investigation(self, key: str) -> Investigation | None:
        return self._read("investigations", key, Investigation)

    def investigations_for_claim(self, key: str) -> list[Investigation]:
        identifier(key)
        return [
            decode(Investigation, raw)
            for raw in self._query(
                "investigations", filters=(("claim_id", key),), overflow=True
            )
        ]

    def put_investigation(self, record: Investigation) -> None:
        self._stage("investigations", record.id, encode(record), create_only=True)

    def get_draft(self, key: str) -> ClarificationDraft | None:
        return self._read("drafts", key, ClarificationDraft)

    def put_draft(self, record: ClarificationDraft) -> None:
        self._put("drafts", record)

    def list_drafts(self, limit: int, cursor: str | None) -> list[ClarificationDraft]:
        return [
            decode(ClarificationDraft, raw)
            for raw in self._query("drafts", limit=limit, cursor=cursor)
        ]

    def get_statement_proposal(self, key: str) -> StatementProposal | None:
        return self._read("statement_proposals", key, StatementProposal)

    def put_statement_proposal(self, record: StatementProposal) -> None:
        self._put("statement_proposals", record)

    def list_statement_imports(
        self, limit: int, cursor: str | None
    ) -> list[StatementImport]:
        return [
            decode(StatementImport, raw)
            for raw in self._query("statement_imports", limit=limit, cursor=cursor)
        ]

    def list_claims(self, limit: int, cursor: str | None) -> list[PaymentClaim]:
        return [
            decode(PaymentClaim, raw)
            for raw in self._query("payment_claims", limit=limit, cursor=cursor)
        ]

    def get_shipment(self, oid: str) -> dict[str, str | bool] | None:
        raw = self._get("shipments", identifier(oid))
        if raw is None:
            return None
        return {
            key: value
            for key, value in raw.items()
            if key not in {"schema_version", "created_at", "updated_at"}
        }

    def __init__(self, root: Any, transaction: Any) -> None:
        self.root, self.transaction = root, transaction
        self.cache: dict[tuple[str, str], dict[str, Any] | None] = {}
        self.pending: dict[tuple[str, str], dict[str, Any]] = {}
        self.deletes: set[tuple[str, str]] = set()
        self.reads = 0
        self.created_at = datetime.now(UTC)

    def _collection(self, collection: str) -> Any:
        # Queries serialize a collection ID separately from their document parent.
        # Passing a slash-joined path as one ID produces invalid StructuredQuery.
        segments = collection.split("/")
        if len(segments) % 2 != 1:
            raise DomainError("invalid_collection", "Invalid collection path", 503)
        for segment in segments:
            identifier(segment)
        reference = self.root.collection(segments[0])
        for offset in range(1, len(segments), 2):
            reference = reference.document(segments[offset]).collection(
                segments[offset + 1]
            )
        return reference

    def _ref(self, collection: str, key: str) -> Any:
        return self._collection(collection).document(identifier(key))

    def _budget(self, count: int = 1) -> None:
        self.reads += count
        if self.reads > MAX_READS:
            raise DomainError(
                "workload_limit", "Transaction requires manual review", 503
            )

    def _get(self, collection: str, key: str) -> dict[str, Any] | None:
        identity = (collection, identifier(key))
        if identity in self.deletes:
            return None
        if identity in self.pending:
            return self.pending[identity]
        if identity not in self.cache:
            self._budget()
            snapshot = self._ref(collection, key).get(
                transaction=self.transaction, timeout=10
            )
            self.cache[identity] = snapshot.to_dict() if snapshot.exists else None
        return self.cache[identity]

    def _stage(
        self,
        collection: str,
        key: str,
        value: dict[str, Any],
        *,
        create_only: bool = False,
    ) -> None:
        # Read before write both protects create and preserves immutable timestamps.
        existing = self._get(collection, key)
        if create_only and existing is not None:
            raise DomainError("duplicate_record", "Record already exists", 409)
        if existing is not None and not isinstance(
            existing.get("created_at"), datetime
        ):
            raise DomainError(
                "invalid_storage", "Stored timestamp requires review", 503
            )
        payload = {
            **value,
            "schema_version": 1,
            "created_at": existing["created_at"]
            if existing
            else value.get("created_at", self.created_at),
            "updated_at": self.created_at,
        }
        self.pending[collection, key] = payload
        if len(self.pending) + len(self.deletes) > MAX_WRITES:
            raise DomainError("workload_limit", "Transaction write limit exceeded", 503)

    def _query(
        self,
        collection: str,
        *,
        filters: tuple[tuple[str, object], ...] = (),
        limit: int = MAX_MATCHES,
        cursor: str | None = None,
        overflow: bool = False,
        before: tuple[str, datetime] | None = None,
        after: tuple[str, int] | None = None,
        include_document_id: bool = False,
    ) -> list[dict[str, Any]]:
        if any(name == collection for name, _ in self.pending) or any(
            name == collection for name, _ in self.deletes
        ):
            raise DomainError(
                "query_after_write",
                "Query related records before staging collection writes",
                503,
            )
        integer(limit, minimum=1)
        if limit > MAX_MATCHES:
            raise DomainError("invalid_limit", "Query limit exceeded", 422)
        query = self._collection(collection)
        for field, value in filters:
            query = query.where(filter=FieldFilter(field, "==", value))
        if after is not None:
            if before is not None or cursor is not None:
                raise DomainError("invalid_cursor", "Conflicting query cursors", 422)
            integer(after[1])
            query = query.where(filter=FieldFilter(after[0], ">", after[1])).order_by(
                after[0]
            )
        if before is not None:
            if cursor is not None:
                raise DomainError(
                    "invalid_cursor", "Time queries do not accept this cursor", 422
                )
            query = query.where(
                filter=FieldFilter(before[0], "<=", before[1])
            ).order_by(before[0])
        query = query.order_by("__name__")
        if cursor is not None:
            query = query.start_after({"__name__": self._ref(collection, cursor)})
        self._budget()  # Empty queries also consume budget.
        snapshots = list(
            query.limit(limit + int(overflow)).stream(
                transaction=self.transaction, timeout=10
            )
        )
        self._budget(len(snapshots))
        if overflow and len(snapshots) > limit:
            raise DomainError(
                "workload_limit", "Too many related records; review required", 503
            )
        records = []
        for snapshot in snapshots:
            raw = snapshot.to_dict()
            if raw is None or raw.get("id", snapshot.id) != snapshot.id:
                raise DomainError("invalid_storage", "Stored identifier mismatch", 503)
            if include_document_id:
                raw = {**raw, "id": snapshot.id}
            self.cache[collection, snapshot.id] = raw
            records.append(raw)
        return records

    def _read[T](self, collection: str, key: str, model: type[T]) -> T | None:
        raw = self._get(collection, key)
        if raw is None:
            return None
        if raw.get("id") != key:
            raise DomainError("invalid_storage", "Stored identifier mismatch", 503)
        return decode(model, raw)

    def _put(self, collection: str, record: Record) -> None:
        self._stage(collection, record.id, encode(record))

    def get_member(self, uid: str) -> Membership | None:
        raw = self._get("members", identifier(uid))
        if raw is None:
            return None
        return Membership(uid, raw.get("role"), raw.get("version", 1))

    def put_member(self, member: Membership) -> None:
        existing = self._get("members", member.id)
        # Older bootstrap memberships contain only role; preserve their fields.
        self.pending["members", member.id] = {
            **(existing or {}),
            **encode(member),
            "created_at": (existing or {}).get("created_at", self.created_at),
            "updated_at": self.created_at,
        }
        if len(self.pending) + len(self.deletes) > MAX_WRITES:
            raise DomainError("transaction_limit", "Transaction requires review", 503)

    def list_members(self, limit: int, cursor: str | None) -> list[Membership]:
        return [
            Membership(raw["id"], raw.get("role"), raw.get("version", 1))
            for raw in self._query(
                "members", limit=limit, cursor=cursor, include_document_id=True
            )
        ]

    def member_role(self, uid: str) -> Role | None:
        erasure = self._get("runtime", "erasure")
        if erasure is not None and erasure.get("active") is True:
            return None
        member = self.get_member(uid)
        return (
            Role(member.role)
            if member is not None and member.role is not None
            else None
        )

    def get_product(self, pid: str) -> Product | None:
        return self._read("products", pid, Product)

    def put_product(self, product: Product) -> None:
        self._put("products", product)

    def get_order(self, oid: str) -> Order | None:
        return self._read("orders", oid, Order)

    def put_order(self, order: Order) -> None:
        self._put("orders", order)

    def get_replay(self, key: str) -> tuple[str, object] | None:
        raw = self._get("idempotency", key)
        if raw is None:
            return None
        if not isinstance(raw.get("digest"), str) or raw.get("schema_version") != 1:
            raise DomainError("invalid_storage", "Stored replay requires review", 503)
        result = raw.get("result")
        if not isinstance(result, dict):
            raise DomainError("invalid_storage", "Stored replay requires review", 503)
        return raw["digest"], decode_result(result)

    def put_replay(self, key: str, digest: str, result: object) -> None:
        self._stage(
            "idempotency",
            key,
            {"digest": digest, "result": encode_result(result)},
            create_only=True,
        )

    def append_audit(self, event: AuditEvent) -> None:
        if self._get("audit_log", event.id) is not None:
            raise DomainError("duplicate_audit", "Audit identifier already exists")
        counter = self._get("runtime", "activity")
        sequence = integer(counter["value"]) + 1 if counter is not None else 1
        self._stage("runtime", "activity", {"value": sequence})
        self._stage(
            "audit_log",
            event.id,
            encode(replace(event, sequence=sequence)),
            create_only=True,
        )

    def list_activity(self, after_sequence: int, limit: int) -> list[AuditEvent]:
        integer(after_sequence)
        return [
            decode(AuditEvent, raw)
            for raw in self._query(
                "audit_log", after=("sequence", after_sequence), limit=limit
            )
        ]

    def put_approval(self, approval: Approval) -> None:
        self._stage("approvals", approval.id, encode(approval), create_only=True)

    def find_approval(self, oid: str, version: int) -> Approval | None:
        identifier(oid)
        records = self._query(
            "approvals",
            filters=(("order_id", oid), ("order_version", version)),
            overflow=True,
        )
        # Decode legacy records without kind as dispatch; never select override.
        approvals = [decode(Approval, raw) for raw in records]
        return next((a for a in approvals if a.kind == "dispatch"), None)

    def payment_state(self, order: Order) -> TenantData:
        state = TenantData(orders={order.id: order})
        own = self._query(
            "allocations", filters=(("order_id", order.id),), overflow=True
        )
        allocations = [decode(Allocation, raw) for raw in own]
        for row_id in {allocation.statement_row_id for allocation in allocations}:
            row = self._get("statement_rows", row_id)
            if row is None:
                raise DomainError(
                    "invalid_storage", "Allocated statement row missing", 503
                )
            amount = row.get("amount_paisa")
            if type(amount) is not int:
                raise DomainError("invalid_storage", "Invalid statement amount", 503)
            state.statement_amounts[row_id] = integer(amount)
            # A common row read makes competing allocation writes conflict when the
            # future allocation writer updates the same row/lock in its transaction.
            related = self._query(
                "allocations", filters=(("statement_row_id", row_id),), overflow=True
            )
            for raw in related:
                allocation = decode(Allocation, raw)
                state.allocations[allocation.id] = allocation
                if allocation.order_id not in state.orders:
                    other = self.get_order(allocation.order_id)
                    if other is None:
                        raise DomainError(
                            "invalid_storage", "Allocated order missing", 503
                        )
                    state.orders[other.id] = other
        return state

    def put_shipment(self, oid: str, shipment: dict[str, str | bool]) -> None:
        self._stage("shipments", oid, shipment, create_only=True)

    def get_statement_row(self, key: str) -> StatementRow | None:
        return self._read("statement_rows", key, StatementRow)

    def put_statement_row(self, row: StatementRow) -> None:
        self._stage("statement_rows", row.id, encode(row), create_only=True)

    def put_statement_import(self, record: StatementImport) -> None:
        self._stage("statement_imports", record.id, encode(record), create_only=True)

    def get_statement_import(self, key: str) -> StatementImport | None:
        return self._read("statement_imports", key, StatementImport)

    def touch_statement_row(self, row: StatementRow) -> None:
        if self.get_statement_row(row.id) != row:
            raise DomainError("stale_version", "Statement row changed")
        self._put("statement_rows", replace(row, version=row.version + 1))

    def touch_payment_lock(self, key: str) -> None:
        old = self._get("payment_locks", identifier(key))
        version = old.get("version", 0) if old else 0
        if type(version) is not int:
            raise DomainError("invalid_storage", "Invalid payment lock", 503)
        self._stage("payment_locks", key, {"version": integer(version) + 1})

    def get_claim(self, key: str) -> PaymentClaim | None:
        return self._read("payment_claims", key, PaymentClaim)

    def claims_for_order(self, oid: str) -> list[PaymentClaim]:
        identifier(oid)
        return [
            decode(PaymentClaim, raw)
            for raw in self._query(
                "payment_claims", filters=(("order_id", oid),), overflow=True
            )
        ]

    def put_claim(self, claim: PaymentClaim) -> None:
        old = self.get_claim(claim.id)
        if old == claim:
            return
        if old is not None and claim.version != old.version + 1:
            raise DomainError("stale_version", "Claim version must advance once")
        if (
            old is not None
            and replace(old, status=claim.status, version=claim.version) != claim
        ):
            raise DomainError("immutable_claim", "New evidence requires a new claim")
        self.touch_payment_lock("ref_" + claim.reference_digest)
        self.touch_payment_lock("sha_" + claim.evidence_sha256)
        self._put("payment_claims", claim)

    def claims_for_reference(self, key: str) -> list[PaymentClaim]:
        return [
            decode(PaymentClaim, raw)
            for raw in self._query(
                "payment_claims", filters=(("reference_digest", key),), overflow=True
            )
        ]

    def current_claims_for_order(
        self, oid: str, evidence_version: int
    ) -> list[PaymentClaim]:
        identifier(oid)
        integer(evidence_version)
        return [
            decode(PaymentClaim, raw)
            for raw in self._query(
                "payment_claims",
                filters=(("order_id", oid), ("evidence_version", evidence_version)),
                overflow=True,
            )
        ]

    def claims_for_evidence(self, sha256: str) -> list[PaymentClaim]:
        return [
            decode(PaymentClaim, raw)
            for raw in self._query(
                "payment_claims", filters=(("evidence_sha256", sha256),), overflow=True
            )
        ]

    def allocations_for_row(self, key: str) -> list[Allocation]:
        return [
            decode(Allocation, raw)
            for raw in self._query(
                "allocations", filters=(("statement_row_id", key),), overflow=True
            )
        ]

    def allocations_for_order(self, key: str) -> list[Allocation]:
        return [
            decode(Allocation, raw)
            for raw in self._query(
                "allocations", filters=(("order_id", key),), overflow=True
            )
        ]

    def put_allocation(self, allocation: Allocation) -> None:
        if allocation.id != allocation.statement_row_id:
            raise DomainError(
                "allocation_conflict", "Statement allocation identifier mismatch"
            )
        self._stage("allocations", allocation.id, encode(allocation), create_only=True)

    def get_job(self, key: str) -> Job | None:
        return self._read("outbox", key, Job)

    def get_rate_window(self, key: str) -> RateWindow | None:
        return self._read("api_limits", key, RateWindow)

    def put_rate_window(self, window: RateWindow) -> None:
        check_window_update(self.get_rate_window(window.id), window)
        self._put("api_limits", window)

    def put_job(self, job: Job) -> None:
        check_job_update(self.get_job(job.id), job)
        self._put("outbox", job)

    def get_queue_size(self) -> int:
        raw = self._get("outbox_meta", "active")
        if raw is None:
            return 0
        value = raw.get("count")
        if (
            raw.get("schema_version") != 1
            or type(raw.get("version")) is not int
            or raw["version"] < 1
            or type(value) is not int
            or not 0 <= value <= MAX_PENDING
        ):
            raise DomainError("invalid_queue", "Queue counter requires review", 503)
        return value

    def set_queue_size(self, size: int) -> None:
        if type(size) is not int or not 0 <= size <= MAX_PENDING:
            raise DomainError("invalid_queue", "Queue counter requires review", 503)
        current = self._get("outbox_meta", "active")
        version = current.get("version", 0) if current else 0
        if type(version) is not int or version < 0:
            raise DomainError("invalid_queue", "Queue counter requires review", 503)
        self._stage("outbox_meta", "active", {"count": size, "version": version + 1})

    def list_due_jobs(self, now: datetime, limit: int) -> list[Job]:
        queued = self._query(
            "outbox",
            filters=(("status", JobStatus.QUEUED.value),),
            limit=limit,
            before=("next_attempt", now),
        )
        expired = self._query(
            "outbox",
            filters=(("status", JobStatus.RUNNING.value),),
            limit=limit,
            before=("lease_until", now),
        )
        jobs = [decode(Job, raw) for raw in queued + expired]
        return sorted(
            jobs, key=lambda job: (job.lease_until or job.not_before, job.id)
        )[:limit]

    def list_products(self, limit: int, cursor: str | None) -> list[Product]:
        return [
            decode(Product, raw)
            for raw in self._query("products", limit=limit, cursor=cursor)
        ]

    def list_orders(self, limit: int, cursor: str | None) -> list[Order]:
        return [
            decode(Order, raw)
            for raw in self._query("orders", limit=limit, cursor=cursor)
        ]

    def get_reservation_settings(self) -> ReservationSettings | None:
        return self._read("settings", "reservation", ReservationSettings)

    def list_customer_orders(
        self, customer_id: str, limit: int, cursor: str | None = None
    ) -> list[Order]:
        return [
            decode(Order, raw)
            for raw in self._query(
                "orders",
                filters=(("customer_id", identifier(customer_id)),),
                limit=limit,
                cursor=cursor,
            )
        ]

    def get_graph_node(self, nid: str) -> GraphNode | None:
        return self._read("evidence_nodes", nid, GraphNode)

    def put_graph_node(self, node: GraphNode) -> None:
        self._stage("evidence_nodes", node.id, encode(node), create_only=True)

    def get_graph_edge(self, eid: str) -> GraphEdge | None:
        return self._read("evidence_edges", eid, GraphEdge)

    def put_graph_edge(self, edge: GraphEdge) -> None:
        self._stage("evidence_edges", edge.id, encode(edge), create_only=True)

    def graph_edges_for_order(self, oid: str) -> list[GraphEdge]:
        identifier(oid)
        records = self._query(
            "evidence_edges", filters=(("order_id", oid),), overflow=True
        )
        records += self._query(
            "evidence_edges", filters=(("related_order_id", oid),), overflow=True
        )
        edges = {raw["id"]: decode(GraphEdge, raw) for raw in records}
        if len(edges) > 100:
            raise DomainError("workload_limit", "Too many graph edges", 503)
        return list(edges.values())

    def graph_edges_for_reference(self, digest: str) -> list[GraphEdge]:
        return [
            decode(GraphEdge, raw)
            for raw in self._query(
                "evidence_edges", filters=(("reference_digest", digest),), overflow=True
            )
        ]

    def get_evidence(self, eid: str) -> Evidence | None:
        return self._read("evidence", eid, Evidence)

    def list_evidence_candidates(self) -> list[Evidence]:
        return [decode(Evidence, raw) for raw in self._query("evidence", overflow=True)]

    def put_evidence(self, evidence: Evidence) -> None:
        check_evidence_update(self.get_evidence(evidence.id), evidence)
        self._put("evidence", evidence)

    def get_conversation(self, cid: str) -> Conversation | None:
        return self._read("conversations", identifier(cid), Conversation)

    def put_conversation(self, conversation: Conversation) -> None:
        check_conversation_update(self.get_conversation(conversation.id), conversation)
        self._put("conversations", conversation)

    def get_message(self, cid: str, mid: str) -> Message | None:
        message = self._read(
            "conversations/" + identifier(cid) + "/messages", identifier(mid), Message
        )
        if message is not None and message.conversation_id != cid:
            raise DomainError("invalid_storage", "Message conversation mismatch", 503)
        return message

    def put_message(self, message: Message) -> None:
        self._stage(
            "conversations/" + identifier(message.conversation_id) + "/messages",
            message.id,
            encode(message),
            create_only=True,
        )

    def get_message_ref(self, mid: str) -> MessageRef | None:
        return self._read("message_refs", identifier(mid), MessageRef)

    def put_message_ref(self, reference: MessageRef) -> None:
        self._stage("message_refs", reference.id, encode(reference), create_only=True)

    def list_conversations(self, limit: int, cursor: str | None) -> list[Conversation]:
        return [
            decode(Conversation, raw)
            for raw in self._query("conversations", limit=limit, cursor=cursor)
        ]

    def list_messages(self, cid: str, limit: int, after_sequence: int) -> list[Message]:
        identifier(cid)
        return [
            decode(Message, raw)
            for raw in self._query(
                "conversations/" + cid + "/messages",
                limit=limit,
                after=("sequence", after_sequence),
            )
        ]

    def put_reservation_settings(self, settings: ReservationSettings) -> None:
        old = self.get_reservation_settings() or ReservationSettings()
        if settings.version != old.version + 1:
            raise DomainError("stale_version", "Reservation settings changed", 409)
        self._put("settings", settings)

    def list_due_expirations(self, now: datetime, limit: int) -> list[Order]:
        utc(now)
        orders: list[Order] = []
        for status in ("DRAFT", "CONFIRMED", "HELD"):
            records = self._query(
                "orders",
                filters=(
                    ("status", status),
                    ("payment_mode", "PREPAID"),
                    ("payment_status", "AWAITING"),
                    ("evidence_version", 0),
                ),
                limit=limit,
                before=("reservation_expires_at", now),
            )
            for raw in records:
                order = decode(Order, raw)
                if (
                    expiry_eligible(order)
                    and order.reservation_expires_at is not None
                    and order.reservation_expires_at <= now
                ):
                    orders.append(order)
        return sorted(
            orders, key=lambda order: (order.reservation_expires_at or now, order.id)
        )[:limit]

    def list_audit(
        self,
        limit: int,
        cursor: str | None,
        *,
        action: str | None = None,
        actor_id: str | None = None,
        target_id: str | None = None,
    ) -> list[AuditEvent]:
        filters: tuple[tuple[str, object], ...] = tuple(
            (name, value)
            for name, value in (
                ("action", action),
                ("actor_id", actor_id),
                ("target_id", target_id),
            )
            if value is not None
        )
        return [
            decode(AuditEvent, raw)
            for raw in self._query(
                "audit_log", limit=limit, cursor=cursor, filters=filters
            )
        ]

    def flush(self) -> None:
        for collection, key in self.deletes:
            self.transaction.delete(self._ref(collection, key))
        for (collection, key), value in self.pending.items():
            ref = self._ref(collection, key)
            if self.cache.get((collection, key)) is None:
                self.transaction.create(ref, value)
            else:
                self.transaction.set(ref, value)
