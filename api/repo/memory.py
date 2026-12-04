from collections.abc import Callable, Iterator
from contextlib import contextmanager
from copy import deepcopy
from dataclasses import asdict, replace
from datetime import datetime
from threading import RLock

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


class MemoryRepository:
    """Synthetic local/test storage only. Never selected automatically by the API."""

    def __init__(self) -> None:
        self._lock = RLock()
        self._tenants: dict[str, TenantData] = {}
        self._members: dict[tuple[str, str], Role] = {}

    def seed_member(self, seller_id: str, uid: str, role: Role) -> None:
        identifier(seller_id)
        identifier(uid)
        if not isinstance(role, Role):
            raise DomainError("invalid_role", "Invalid role", 422)
        with self._lock:
            self._members[seller_id, uid] = role

    def member_role(self, seller_id: str, uid: str) -> Role | None:
        identifier(seller_id)
        identifier(uid)
        with self._lock:
            if seller_id in self._tenants and self._tenants[seller_id].erasure_active:
                return None
            record = self._tenants.get(seller_id, TenantData()).memberships.get(uid)
            if record is not None:
                return Role(record.role) if record.role else None
            return self._members.get((seller_id, uid))

    def run[T](self, seller_id: str, work: Callable[[UnitOfWork], T]) -> T:
        with self.transaction(seller_id) as data:
            return work(MemoryUnitOfWork(self, seller_id, data))

    @contextmanager
    def transaction(self, seller_id: str) -> Iterator[TenantData]:
        identifier(seller_id)
        with self._lock:
            snapshot = deepcopy(self._tenants.get(seller_id, TenantData()))
            original_audit = snapshot.audit
            yield snapshot
            if snapshot.audit[: len(original_audit)] != original_audit:
                raise DomainError("immutable_audit", "Audit history cannot be changed")
            # Copy on commit prevents references escaping the transaction boundary.
            self._tenants[seller_id] = deepcopy(snapshot)


class MemoryUnitOfWork:
    def get_advisory(self, aid: str) -> AdvisoryRequest | None:
        return self.data.advisory_requests.get(identifier(aid))

    def put_advisory(self, record: AdvisoryRequest) -> None:
        check_advisory_update(self.get_advisory(record.id), record)
        self.data.advisory_requests[record.id] = record

    def list_advisories(
        self, limit: int, cursor: str | None = None
    ) -> list[AdvisoryRequest]:
        return [
            self.data.advisory_requests[k]
            for k in sorted(self.data.advisory_requests)
            if cursor is None or k > cursor
        ][:limit]

    def get_voice(self, vid: str) -> VoiceAsset | None:
        return self.data.voice_assets.get(identifier(vid))

    def list_voice_candidates(self) -> list[VoiceAsset]:
        return self._bounded(list(self.data.voice_assets.values()))

    def put_voice(self, record: VoiceAsset) -> None:
        check_voice_update(self.get_voice(record.id), record)
        self.data.voice_assets[record.id] = record

    def get_retention_plan(self, rid: str) -> RetentionPlan | None:
        return self.data.retention_plans.get(identifier(rid))

    def put_retention_plan(self, record: RetentionPlan) -> None:
        self.data.retention_plans[record.id] = record

    def submissions_for_evidence(self, eid: str) -> list[ReceiptSubmission]:
        identifier(eid)
        return self._bounded(
            [
                record
                for record in self.data.receipt_submissions.values()
                if record.evidence_id == eid
            ]
        )

    def get_privacy_policy(self) -> PrivacyPolicy | None:
        return self.data.privacy_policy

    def put_privacy_policy(self, record: PrivacyPolicy) -> None:
        self.data.privacy_policy = record

    def get_erasure_request(self, rid: str) -> ErasureRequest | None:
        return self.data.erasure_requests.get(identifier(rid))

    def put_erasure_request(self, record: ErasureRequest) -> None:
        self.data.erasure_requests[record.id] = record

    def activate_erasure(self) -> None:
        self.data.erasure_active = True

    def export_records(
        self, collection: str, limit: int, cursor: str | None
    ) -> list[dict[str, object]]:
        from api.services.privacy import EXPORT_COLLECTIONS

        attribute = EXPORT_COLLECTIONS.get(collection)
        if attribute is None:
            raise DomainError("invalid_export", "Unsupported export collection", 422)
        if collection == "audit_log":
            return [asdict(record) for record in self.list_audit(limit, cursor)]
        records = getattr(self.data, attribute)
        if collection == "messages":
            records = {record.id: record for record in records.values()}
        return [
            (
                dict(records[key], id=key)
                if isinstance(records[key], dict)
                else asdict(records[key])
            )
            for key in sorted(records)
            if cursor is None or key > cursor
        ][:limit]

    def expired_evidence(self, before: datetime, limit: int) -> list[Evidence]:
        return sorted(
            (
                record
                for record in self.data.evidence.values()
                if record.received_at <= before
            ),
            key=lambda record: (record.received_at, record.id),
        )[:limit]

    def delete_private_record(self, collection: str, key: str) -> None:
        identifier(key)
        if collection == "evidence":
            self.data.evidence.pop(key, None)
        elif collection == "voice_assets":
            self.data.voice_assets.pop(key, None)
        elif collection == "advisory_requests":
            self.data.advisory_requests.pop(key, None)
        elif collection == "message_refs":
            self.data.message_refs.pop(key, None)
        elif collection.startswith("conversations/") and collection.endswith(
            "/messages"
        ):
            cid = identifier(collection.split("/")[1])
            self.data.messages.pop((cid, key), None)
        else:
            raise DomainError(
                "invalid_erasure", "Unsupported private retention collection", 422
            )

    def retire_conversation_content(self, cid: str, before: datetime) -> None:
        identifier(cid)
        current = self.get_conversation(cid)
        if current is None:
            return
        replays = [
            (key, digest, result)
            for key, (digest, result) in self.data.idempotency.items()
            if isinstance(result, Conversation) and result.id == cid
        ]
        if len(replays) > 100:
            raise DomainError(
                "retention_limit",
                "Conversation replay cleanup requires scoped operator review",
                503,
            )
        self.data.conversations[cid] = retire_conversation_text(current, before)
        for key, digest, result in replays:
            self.data.idempotency[key] = (
                digest,
                retire_conversation_text(result, before, advance_version=False),
            )

    def get_customer(self, cid: str) -> CustomerProfile | None:
        return self.data.customers.get(identifier(cid))

    def put_customer(self, record: CustomerProfile) -> None:
        self.data.customers[record.id] = record

    def list_customers(self, limit: int, cursor: str | None) -> list[CustomerProfile]:
        return [
            self.data.customers[key]
            for key in sorted(self.data.customers)
            if cursor is None or key > cursor
        ][:limit]

    def get_receipt_submission(self, key: str) -> ReceiptSubmission | None:
        return self.data.receipt_submissions.get(identifier(key))

    def put_receipt_submission(self, record: ReceiptSubmission) -> None:
        check_submission_update(self.get_receipt_submission(record.id), record)
        self.data.receipt_submissions[record.id] = record

    def get_business_settings(self) -> BusinessSettings | None:
        return self.data.business_settings

    def put_business_settings(self, record: BusinessSettings) -> None:
        self.data.business_settings = record

    def get_investigation(self, key: str) -> Investigation | None:
        return self.data.investigations.get(identifier(key))

    def investigations_for_claim(self, key: str) -> list[Investigation]:
        identifier(key)
        return self._bounded(
            [
                record
                for record in self.data.investigations.values()
                if record.claim_id == key
            ]
        )

    def put_investigation(self, record: Investigation) -> None:
        if record.id in self.data.investigations:
            raise DomainError("immutable_finding", "Investigation already exists", 409)
        self.data.investigations[record.id] = record

    def get_draft(self, key: str) -> ClarificationDraft | None:
        return self.data.drafts.get(identifier(key))

    def put_draft(self, record: ClarificationDraft) -> None:
        self.data.drafts[record.id] = record

    def list_drafts(self, limit: int, cursor: str | None) -> list[ClarificationDraft]:
        return [
            self.data.drafts[key]
            for key in sorted(self.data.drafts)
            if cursor is None or key > cursor
        ][:limit]

    def get_statement_proposal(self, key: str) -> StatementProposal | None:
        return self.data.statement_proposals.get(identifier(key))

    def put_statement_proposal(self, record: StatementProposal) -> None:
        self.data.statement_proposals[record.id] = record

    def list_statement_imports(
        self, limit: int, cursor: str | None
    ) -> list[StatementImport]:
        return [
            self.data.statement_imports[key]
            for key in sorted(self.data.statement_imports)
            if cursor is None or key > cursor
        ][:limit]

    def list_claims(self, limit: int, cursor: str | None) -> list[PaymentClaim]:
        return [
            self.data.payment_claims[key]
            for key in sorted(self.data.payment_claims)
            if cursor is None or key > cursor
        ][:limit]

    def get_shipment(self, oid: str) -> dict[str, str | bool] | None:
        return self.data.shipments.get(identifier(oid))

    def __init__(self, repo: MemoryRepository, sid: str, data: TenantData) -> None:
        self.repo, self.sid, self.data = repo, sid, data
        self._audit_before = deepcopy(data)

    def audit_hashes(self) -> tuple[str, str]:
        def documents(data: TenantData) -> dict[tuple[str, str], object]:
            result: dict[tuple[str, str], object] = {}
            for attribute, collection in (
                ("memberships", "members"),
                ("advisory_requests", "advisory_requests"),
                ("products", "products"),
                ("customers", "customers"),
                ("orders", "orders"),
                ("allocations", "allocations"),
                ("approvals", "approvals"),
                ("shipments", "shipments"),
                ("statement_rows", "statement_rows"),
                ("statement_imports", "statement_imports"),
                ("payment_claims", "payment_claims"),
                ("outbox", "outbox"),
                ("conversations", "conversations"),
                ("message_refs", "message_refs"),
                ("evidence", "evidence"),
                ("graph_nodes", "evidence_nodes"),
                ("graph_edges", "evidence_edges"),
                ("investigations", "investigations"),
                ("drafts", "drafts"),
                ("statement_proposals", "statement_proposals"),
                ("receipt_submissions", "receipt_submissions"),
            ):
                result.update(
                    ((collection, key), record)
                    for key, record in getattr(data, attribute).items()
                )
            result.update(
                (("conversations/" + cid + "/messages", mid), record)
                for (cid, mid), record in data.messages.items()
            )
            result.update(
                (("erasure_requests", key), record)
                for key, record in data.erasure_requests.items()
            )
            result.update(
                (("retention_plans", key), record)
                for key, record in data.retention_plans.items()
            )
            if data.privacy_policy is not None:
                result["settings", "privacy"] = data.privacy_policy
            if data.business_settings is not None:
                result["settings", "business"] = data.business_settings
            result.update(
                (("voice_assets", key), record)
                for key, record in data.voice_assets.items()
            )
            if data.reservation_settings is not None:
                result["settings", "reservation"] = data.reservation_settings
            return result

        before, after = documents(self._audit_before), documents(self.data)
        for key in before:
            if key not in after:
                after[key] = None
        return state_hashes(before, after)

    def get_member(self, uid: str) -> Membership | None:
        identifier(uid)
        if uid in self.data.memberships:
            return self.data.memberships[uid]
        role = self.repo._members.get((self.sid, uid))
        return Membership(uid, role.value) if role is not None else None

    def put_member(self, member: Membership) -> None:
        self.data.memberships[member.id] = member

    def list_members(self, limit: int, cursor: str | None) -> list[Membership]:
        keys = set(self.data.memberships) | {
            uid for sid, uid in self.repo._members if sid == self.sid
        }
        return [
            record
            for uid in sorted(keys)
            if (cursor is None or uid > cursor)
            and (record := self.get_member(uid)) is not None
        ][:limit]

    def member_role(self, uid: str) -> Role | None:
        if self.data.erasure_active:
            return None
        member = self.get_member(uid)
        return (
            Role(member.role)
            if member is not None and member.role is not None
            else None
        )

    def get_product(self, pid: str) -> Product | None:
        return self.data.products.get(identifier(pid))

    def get_graph_node(self, nid: str) -> GraphNode | None:
        return self.data.graph_nodes.get(identifier(nid))

    def put_graph_node(self, node: GraphNode) -> None:
        if node.id in self.data.graph_nodes:
            raise DomainError("immutable_graph", "Graph nodes are immutable", 409)
        self.data.graph_nodes[node.id] = node

    def get_graph_edge(self, eid: str) -> GraphEdge | None:
        return self.data.graph_edges.get(identifier(eid))

    def put_graph_edge(self, edge: GraphEdge) -> None:
        if edge.id in self.data.graph_edges:
            raise DomainError("immutable_graph", "Graph edges are immutable", 409)
        self.data.graph_edges[edge.id] = edge

    def graph_edges_for_order(self, oid: str) -> list[GraphEdge]:
        identifier(oid)
        return self._bounded(
            [
                edge
                for edge in self.data.graph_edges.values()
                if oid in (edge.order_id, edge.related_order_id)
            ]
        )

    def graph_edges_for_reference(self, digest: str) -> list[GraphEdge]:
        return self._bounded(
            [
                edge
                for edge in self.data.graph_edges.values()
                if edge.reference_digest == digest
            ]
        )

    def get_evidence(self, eid: str) -> Evidence | None:
        return self.data.evidence.get(identifier(eid))

    def list_evidence_candidates(self) -> list[Evidence]:
        return self._bounded(list(self.data.evidence.values()))

    def put_evidence(self, evidence: Evidence) -> None:
        check_evidence_update(self.get_evidence(evidence.id), evidence)
        self.data.evidence[evidence.id] = evidence

    def get_conversation(self, cid: str) -> Conversation | None:
        return self.data.conversations.get(identifier(cid))

    def put_conversation(self, conversation: Conversation) -> None:
        check_conversation_update(self.get_conversation(conversation.id), conversation)
        self.data.conversations[conversation.id] = conversation

    def get_message(self, cid: str, mid: str) -> Message | None:
        message = self.data.messages.get((identifier(cid), identifier(mid)))
        if message is not None and (
            message.conversation_id != cid or message.id != mid
        ):
            raise DomainError("invalid_storage", "Message conversation mismatch", 503)
        return message

    def put_message(self, message: Message) -> None:
        if self.get_message(message.conversation_id, message.id) is not None:
            raise DomainError("duplicate_record", "Message is immutable", 409)
        self.data.messages[message.conversation_id, message.id] = message

    def get_message_ref(self, mid: str) -> MessageRef | None:
        return self.data.message_refs.get(identifier(mid))

    def put_message_ref(self, reference: MessageRef) -> None:
        if self.get_message_ref(reference.id) is not None:
            raise DomainError("duplicate_record", "Message reference is immutable", 409)
        self.data.message_refs[reference.id] = reference

    def list_conversations(self, limit: int, cursor: str | None) -> list[Conversation]:
        return [
            self.data.conversations[key]
            for key in sorted(self.data.conversations)
            if cursor is None or key > cursor
        ][:limit]

    def list_messages(self, cid: str, limit: int, after_sequence: int) -> list[Message]:
        identifier(cid)
        return sorted(
            [
                message
                for (conversation_id, _), message in self.data.messages.items()
                if conversation_id == cid and message.sequence > after_sequence
            ],
            key=lambda message: (message.sequence, message.id),
        )[:limit]

    def get_rate_window(self, key: str) -> RateWindow | None:
        return self.data.rate_windows.get(identifier(key))

    def put_rate_window(self, window: RateWindow) -> None:
        check_window_update(self.get_rate_window(window.id), window)
        self.data.rate_windows[window.id] = window

    def put_product(self, product: Product) -> None:
        self.data.products[product.id] = product

    def get_order(self, oid: str) -> Order | None:
        return self.data.orders.get(identifier(oid))

    def get_reservation_settings(self) -> ReservationSettings | None:
        return self.data.reservation_settings

    def put_reservation_settings(self, settings: ReservationSettings) -> None:
        old = self.get_reservation_settings() or ReservationSettings()
        if settings.version != old.version + 1:
            raise DomainError("stale_version", "Reservation settings changed", 409)
        self.data.reservation_settings = settings

    def list_due_expirations(self, now: datetime, limit: int) -> list[Order]:
        utc(now)
        return sorted(
            [
                order
                for order in self.data.orders.values()
                if expiry_eligible(order)
                and order.reservation_expires_at is not None
                and order.reservation_expires_at <= now
            ],
            key=lambda order: (order.reservation_expires_at or now, order.id),
        )[:limit]

    def put_order(self, order: Order) -> None:
        self.data.orders[order.id] = order

    def get_replay(self, key: str) -> tuple[str, object] | None:
        return self.data.idempotency.get(key)

    def put_replay(self, key: str, digest: str, result: object) -> None:
        self.data.idempotency[key] = (digest, result)

    def append_audit(self, event: AuditEvent) -> None:
        if any(previous.id == event.id for previous in self.data.audit):
            raise DomainError("duplicate_audit", "Audit identifier already exists")
        sequence = max((item.sequence for item in self.data.audit), default=0) + 1
        self.data.audit += (replace(event, sequence=sequence),)

    def list_activity(self, after_sequence: int, limit: int) -> list[AuditEvent]:
        integer(after_sequence)
        return sorted(
            (event for event in self.data.audit if event.sequence > after_sequence),
            key=lambda event: event.sequence,
        )[:limit]

    def put_approval(self, approval: Approval) -> None:
        if approval.id in self.data.approvals:
            raise DomainError("duplicate_record", "Record already exists", 409)
        self.data.approvals[approval.id] = approval

    def find_approval(self, oid: str, version: int) -> Approval | None:
        return next(
            (
                a
                for a in self.data.approvals.values()
                if a.order_id == oid
                and a.order_version == version
                and a.kind == "dispatch"
            ),
            None,
        )

    def payment_state(self, order: Order) -> TenantData:
        return self.data

    def put_shipment(self, oid: str, shipment: dict[str, str | bool]) -> None:
        self.data.shipments[oid] = shipment

    def get_statement_row(self, key: str) -> StatementRow | None:
        return self.data.statement_rows.get(identifier(key))

    def put_statement_row(self, row: StatementRow) -> None:
        if row.id in self.data.statement_rows:
            raise DomainError("duplicate_record", "Statement row already exists")
        self.data.statement_rows[row.id] = row
        self.data.statement_amounts[row.id] = row.amount_paisa

    def put_statement_import(self, record: StatementImport) -> None:
        if record.id in self.data.statement_imports:
            raise DomainError("duplicate_record", "Statement import already exists")
        self.data.statement_imports[record.id] = record

    def get_statement_import(self, key: str) -> StatementImport | None:
        return self.data.statement_imports.get(identifier(key))

    def touch_statement_row(self, row: StatementRow) -> None:
        if self.data.statement_rows.get(row.id) != row:
            raise DomainError("stale_version", "Statement row changed")
        self.data.statement_rows[row.id] = replace(row, version=row.version + 1)

    def touch_payment_lock(self, key: str) -> None:
        identifier(key)
        self.data.payment_locks[key] = self.data.payment_locks.get(key, 0) + 1

    def get_claim(self, key: str) -> PaymentClaim | None:
        return self.data.payment_claims.get(identifier(key))

    def claims_for_order(self, oid: str) -> list[PaymentClaim]:
        identifier(oid)
        return self._bounded(
            [
                claim
                for claim in self.data.payment_claims.values()
                if claim.order_id == oid
            ]
        )

    def put_claim(self, claim: PaymentClaim) -> None:
        old = self.data.payment_claims.get(claim.id)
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
        self.data.payment_claims[claim.id] = claim

    @staticmethod
    def _bounded[T](items: list[T]) -> list[T]:
        if len(items) > 100:
            raise DomainError("workload_limit", "Too many related records", 503)
        return items

    def claims_for_reference(self, key: str) -> list[PaymentClaim]:
        return self._bounded(
            [c for c in self.data.payment_claims.values() if c.reference_digest == key]
        )

    def current_claims_for_order(
        self, oid: str, evidence_version: int
    ) -> list[PaymentClaim]:
        identifier(oid)
        return self._bounded(
            [
                c
                for c in self.data.payment_claims.values()
                if c.order_id == oid and c.evidence_version == evidence_version
            ]
        )

    def claims_for_evidence(self, sha256: str) -> list[PaymentClaim]:
        return self._bounded(
            [
                c
                for c in self.data.payment_claims.values()
                if c.evidence_sha256 == sha256
            ]
        )

    def allocations_for_row(self, key: str) -> list[Allocation]:
        return self._bounded(
            [a for a in self.data.allocations.values() if a.statement_row_id == key]
        )

    def allocations_for_order(self, key: str) -> list[Allocation]:
        return self._bounded(
            [a for a in self.data.allocations.values() if a.order_id == key]
        )

    def put_allocation(self, allocation: Allocation) -> None:
        if (
            allocation.id != allocation.statement_row_id
            or allocation.id in self.data.allocations
        ):
            raise DomainError("allocation_conflict", "Statement row already allocated")
        self.data.allocations[allocation.id] = allocation

    def get_job(self, key: str) -> Job | None:
        return self.data.outbox.get(identifier(key))

    def put_job(self, job: Job) -> None:
        check_job_update(self.data.outbox.get(job.id), job)
        self.data.outbox[job.id] = job

    def get_queue_size(self) -> int:
        value = self.data.queue_size
        if type(value) is not int or not 0 <= value <= MAX_PENDING:
            raise DomainError("invalid_queue", "Queue counter requires review", 503)
        return value

    def set_queue_size(self, size: int) -> None:
        if type(size) is not int or not 0 <= size <= MAX_PENDING:
            raise DomainError("invalid_queue", "Queue counter requires review", 503)
        self.data.queue_size = size

    def list_due_jobs(self, now: datetime, limit: int) -> list[Job]:
        eligible = [
            job
            for job in self.data.outbox.values()
            if job.status == JobStatus.QUEUED
            and job.not_before <= now
            or job.status == JobStatus.RUNNING
            and job.lease_until is not None
            and job.lease_until <= now
        ]
        return sorted(
            eligible, key=lambda job: (job.lease_until or job.not_before, job.id)
        )[:limit]

    def list_products(self, limit: int, cursor: str | None) -> list[Product]:
        return [
            self.data.products[k]
            for k in sorted(self.data.products)
            if cursor is None or k > cursor
        ][:limit]

    def list_orders(self, limit: int, cursor: str | None) -> list[Order]:
        return [
            self.data.orders[k]
            for k in sorted(self.data.orders)
            if cursor is None or k > cursor
        ][:limit]

    def list_customer_orders(
        self, customer_id: str, limit: int, cursor: str | None = None
    ) -> list[Order]:
        identifier(customer_id)
        return [
            self.data.orders[k]
            for k in sorted(self.data.orders)
            if (cursor is None or k > cursor)
            and self.data.orders[k].customer_id == customer_id
        ][:limit]

    def list_audit(
        self,
        limit: int,
        cursor: str | None,
        *,
        action: str | None = None,
        actor_id: str | None = None,
        target_id: str | None = None,
    ) -> list[AuditEvent]:
        return sorted(
            (
                event
                for event in self.data.audit
                if (cursor is None or event.id > cursor)
                and (action is None or event.action == action)
                and (actor_id is None or event.actor_id == actor_id)
                and (target_id is None or event.target_id == target_id)
            ),
            key=lambda event: event.id,
        )[:limit]
