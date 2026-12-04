"""Owner-authorized exports, bounded retention and resumable tenant erasure."""

import hmac
import json
from dataclasses import asdict, replace
from datetime import timedelta
from hashlib import sha256
from uuid import uuid4

from api.domain.evidence import Evidence
from api.domain.jobs import TERMINAL
from api.domain.models import Actor, DomainError, OrderStatus, identifier
from api.domain.privacy import ErasureRequest, PrivacyPolicy, RetentionPlan
from api.domain.voice import VoiceAsset
from api.repo.base import Repository, UnitOfWork
from api.repo.privacy_store import ErasureStore
from api.security.customer_vault import CustomerVault
from api.security.evidence_storage import EvidenceStorage
from api.security.sealed_text import SealedTextVault
from api.services.commerce import CommerceService

EXPORT_COLLECTIONS = {
    "advisory_requests": "advisory_requests",
    "products": "products",
    "orders": "orders",
    "customers": "customers",
    "conversations": "conversations",
    "payment_claims": "payment_claims",
    "statement_rows": "statement_rows",
    "statement_imports": "statement_imports",
    "allocations": "allocations",
    "approvals": "approvals",
    "evidence": "evidence",
    "voice_assets": "voice_assets",
    "audit_log": "audit",
    "evidence_nodes": "graph_nodes",
    "evidence_edges": "graph_edges",
    "drafts": "drafts",
    "outbox": "outbox",
    "investigations": "investigations",
    "statement_proposals": "statement_proposals",
    "receipt_submissions": "receipt_submissions",
    "shipments": "shipments",
}


class PrivacyService(CommerceService):
    def __init__(
        self,
        repo: Repository,
        storage: EvidenceStorage,
        eraser: ErasureStore,
        reference_key: bytes,
        vault: CustomerVault | None,
        enabled: bool = False,
    ) -> None:
        super().__init__(repo, reference_key=reference_key)
        self.storage, self.eraser, self.vault, self.enabled = (
            storage,
            eraser,
            vault,
            enabled,
        )

    def _digest(self, sid: str, uid: str, purpose: str) -> str:
        assert self.reference_key is not None
        return hmac.digest(
            self.reference_key,
            f"privacy\0{identifier(sid)}\0{identifier(uid)}\0{purpose}".encode(),
            "sha256",
        ).hex()

    def export(
        self,
        actor: Actor,
        collection: str,
        limit: int = 50,
        cursor: str | None = None,
        conversation_id: str | None = None,
    ) -> dict[str, object]:
        self.require_human()
        self._page(limit, cursor)
        if collection not in EXPORT_COLLECTIONS and collection != "messages":
            raise DomainError("invalid_export", "Unsupported export collection", 422)

        def work(uow: UnitOfWork) -> dict[str, object]:
            self._check_role(actor, uow.member_role(actor.uid), owner_only=True)
            if collection == "messages":
                if (
                    conversation_id is None
                    or uow.get_conversation(identifier(conversation_id)) is None
                ):
                    raise DomainError("not_found", "Export conversation not found", 404)
                previous = uow.get_message(conversation_id, cursor) if cursor else None
                if cursor and previous is None:
                    raise DomainError(
                        "invalid_cursor",
                        "Export cursor is not in this conversation",
                        422,
                    )
                items: list[dict[str, object]] = [
                    asdict(item)
                    for item in uow.list_messages(
                        conversation_id, limit, previous.sequence if previous else 0
                    )
                ]
            else:
                items = uow.export_records(collection, limit, cursor)
            if collection in {"conversations", "messages"}:
                for item in items:
                    replies = (
                        item.get("replies", ())
                        if collection == "conversations"
                        else [item]
                    )
                    if not isinstance(replies, (list, tuple)):
                        raise DomainError(
                            "invalid_storage",
                            "Conversation export requires review",
                            503,
                        )
                    latest_text = None
                    for reply in replies:
                        if not isinstance(reply, dict):
                            raise DomainError(
                                "invalid_storage", "Reply export requires review", 503
                            )
                        sealed = reply.pop("private_text_sealed", None)
                        if sealed is not None:
                            if self.vault is None:
                                raise DomainError(
                                    "customer_key_required",
                                    "Private export key is not configured",
                                    503,
                                )
                            vault = SealedTextVault(self.vault.fernet)
                            rid = (
                                sha256(
                                    json.dumps(
                                        [str(item["id"]), str(reply["id"])]
                                    ).encode()
                                ).hexdigest()
                                if collection == "conversations"
                                else str(item["id"])
                            )
                            reply["text"] = vault.open(
                                actor.seller_id,
                                rid,
                                "seller-reply"
                                if collection == "conversations"
                                else "message-text",
                                str(sealed),
                            )
                        latest_text = reply["text"] if sealed is not None else None
                    if collection == "conversations" and latest_text is not None:
                        item["sales_reply"] = latest_text
            if collection == "customers":
                if self.vault is None:
                    raise DomainError(
                        "customer_key_required",
                        "Customer export key is not configured",
                        503,
                    )
                for item in items:
                    values = self.vault.open(
                        actor.seller_id, str(item["id"]), str(item.pop("sealed"))
                    )
                    item.update(values)
            if collection == "advisory_requests":
                if self.vault is None:
                    raise DomainError(
                        "customer_key_required",
                        "Private export key is not configured",
                        503,
                    )
                vault = SealedTextVault(self.vault.fernet)
                for item in items:
                    for field, purpose in (
                        ("input_sealed", "advisory-input"),
                        ("output_sealed", "advisory-output"),
                    ):
                        sealed = item.pop(field, None)
                        item[field.removesuffix("_sealed")] = (
                            json.loads(
                                vault.open(
                                    actor.seller_id,
                                    str(item["id"]),
                                    purpose,
                                    str(sealed),
                                )
                            )
                            if sealed
                            else None
                        )
            self._audit(uow, actor, "privacy.exported", actor.seller_id)
            return {
                "collection": collection,
                "items": items,
                "next_cursor": items[-1]["id"] if len(items) == limit else None,
            }

        return self.repo.run(actor.seller_id, work)

    def get_policy(self, actor: Actor) -> PrivacyPolicy:
        self.authorize(actor, owner_only=True)
        return self._read(
            actor, lambda uow: uow.get_privacy_policy() or PrivacyPolicy()
        )

    def set_policy(
        self,
        actor: Actor,
        key: str,
        expected_version: int,
        evidence_days: int,
        chat_days: int,
    ) -> PrivacyPolicy:
        self.require_human()

        def change(uow: UnitOfWork) -> PrivacyPolicy:
            old = uow.get_privacy_policy() or PrivacyPolicy()
            if old.version != expected_version:
                raise DomainError("stale_version", "Privacy policy changed", 409)
            record = PrivacyPolicy(
                evidence_days=evidence_days,
                chat_days=chat_days,
                version=old.version + 1,
            )
            uow.put_privacy_policy(record)
            self._audit(uow, actor, "privacy.policy_updated", record.id)
            return record

        return self._mutate(
            actor,
            key,
            "privacy.policy",
            [expected_version, evidence_days, chat_days],
            change,
            owner_only=True,
        )

    def request_erasure(self, actor: Actor, key: str, reason: str) -> ErasureRequest:
        self.require_human()
        if not self.enabled:
            raise DomainError("erasure_disabled", "Tenant erasure is not enabled", 403)
        if not reason.strip() or len(reason) > 1000:
            raise DomainError("invalid_reason", "Bounded erasure reason required", 422)
        identifier(key)
        rid = self._digest(actor.seller_id, actor.uid, "request:" + key)
        requester = self._digest(actor.seller_id, actor.uid, "requester")
        payload = sha256(reason.encode()).hexdigest()

        def begin(uow: UnitOfWork) -> ErasureRequest:
            previous = uow.get_erasure_request(rid)
            if previous is not None:
                if (
                    previous.requester_digest != requester
                    or previous.payload_digest != payload
                ):
                    raise DomainError(
                        "idempotency_conflict", "Erasure request changed", 409
                    )
                return previous
            self._check_role(actor, uow.member_role(actor.uid), owner_only=True)
            record = ErasureRequest(rid, requester, payload, self.clock.now())
            uow.put_erasure_request(record)
            self._audit(uow, actor, "privacy.erasure_requested", rid)
            uow.activate_erasure()
            return record

        return self.repo.run(actor.seller_id, begin)

    def purge_expired(
        self, actor: Actor, key: str, expected_policy_version: int
    ) -> RetentionPlan:
        self.require_human()

        def plan(uow: UnitOfWork) -> RetentionPlan:
            policy = uow.get_privacy_policy() or PrivacyPolicy()
            if policy.version != expected_policy_version:
                raise DomainError("stale_version", "Privacy policy changed", 409)
            now = self.clock.now()
            products = uow.list_products(100, None)
            if len(products) == 100 and uow.list_products(1, products[-1].id):
                raise DomainError(
                    "retention_limit",
                    "Catalog retention scope requires operator review",
                    503,
                )
            photos = {eid for product in products for eid in product.photo_evidence_ids}
            selected: list[Evidence] = []
            skipped = 0
            for image in sorted(
                uow.list_evidence_candidates(),
                key=lambda item: (item.received_at, item.id),
            ):
                if image.received_at > now - timedelta(days=policy.evidence_days):
                    continue
                if len(selected) >= 20:
                    break
                if image.status == "purging":
                    skipped += 1
                    continue
                protected = image.id in photos
                for claim in uow.claims_for_evidence(image.sha256):
                    order = uow.get_order(claim.order_id)
                    if (
                        order is not None
                        and order.evidence_version == claim.evidence_version
                        and order.status
                        not in {
                            OrderStatus.CANCELLED,
                            OrderStatus.EXPIRED,
                            OrderStatus.DELIVERED,
                        }
                    ):
                        protected = True
                for submission in uow.submissions_for_evidence(image.id):
                    job = uow.get_job(submission.id)
                    if (
                        job is not None
                        and job.status not in TERMINAL
                        and job.deadline > now
                    ):
                        protected = True
                if protected:
                    skipped += 1
                else:
                    selected.append(image)
            voices: list[VoiceAsset] = []
            for audio in uow.list_voice_candidates():
                if len(selected) + len(voices) >= 20:
                    break
                if audio.received_at > now - timedelta(days=policy.evidence_days):
                    continue
                if audio.status == "purging":
                    skipped += 1
                    continue
                protected = False
                if audio.purpose == "copilot":
                    question_job = uow.get_job(
                        sha256(("copilot-voice:" + audio.id).encode()).hexdigest()
                    )
                    if (
                        question_job is not None
                        and question_job.status not in TERMINAL
                        and question_job.deadline > now
                    ):
                        protected = True
                voice_messages = uow.list_messages(audio.conversation_id, 100, 0)
                if len(voice_messages) == 100 and uow.list_messages(
                    audio.conversation_id, 1, voice_messages[-1].sequence
                ):
                    raise DomainError(
                        "retention_limit",
                        "Voice conversation requires scoped operator review",
                        503,
                    )
                for message in voice_messages:
                    if message.voice_id == audio.id:
                        job = uow.get_job(message.run_id)
                        if (
                            job is not None
                            and job.status not in TERMINAL
                            and job.deadline > now
                        ):
                            protected = True
                if protected:
                    skipped += 1
                else:
                    voices.append(audio)
            conversations = uow.list_conversations(100, None)
            if len(conversations) == 100 and uow.list_conversations(
                1, conversations[-1].id
            ):
                raise DomainError(
                    "retention_limit",
                    "Conversation retention scope requires operator review",
                    503,
                )
            messages: list[tuple[str, str]] = []
            for conversation in conversations:
                for message in uow.list_messages(conversation.id, 100, 0):
                    if len(selected) + len(voices) + len(messages) >= 20:
                        break
                    if message.ts > now - timedelta(days=policy.chat_days):
                        continue
                    job = uow.get_job(message.run_id)
                    if (
                        job is not None
                        and job.status not in TERMINAL
                        and job.deadline > now
                    ):
                        skipped += 1
                    else:
                        messages.append((conversation.id, message.id))
                if len(selected) + len(voices) + len(messages) >= 20:
                    break
            advisory_ids: list[str] = []
            for advisory in uow.list_advisories(100):
                if (
                    len(selected) + len(voices) + len(messages) + len(advisory_ids)
                    >= 20
                ):
                    break
                if advisory.ts <= now - timedelta(days=policy.chat_days):
                    job = uow.get_job(
                        sha256(("advisory-job:" + advisory.id).encode()).hexdigest()
                    )
                    if (
                        job is not None
                        and job.status not in TERMINAL
                        and job.deadline > now
                    ):
                        skipped += 1
                    else:
                        advisory_ids.append(advisory.id)
            conversation_ids: list[str] = []
            chat_before = now - timedelta(days=policy.chat_days)
            for conversation in conversations:
                if (
                    len(selected) + len(voices) + len(messages) + len(advisory_ids)
                    >= 20
                ):
                    break
                if conversation.ts > chat_before or any(
                    reply.ts > chat_before for reply in conversation.replies
                ):
                    continue
                if not (
                    conversation.sales_state
                    or conversation.sales_reply
                    not in {None, "Expired conversation content"}
                    or any(
                        reply.private_text_sealed is not None
                        or reply.text != "Expired conversation content"
                        for reply in conversation.replies
                    )
                ):
                    continue
                remaining = uow.list_messages(conversation.id, 100, 0)
                if (
                    len(remaining) == 100
                    and uow.list_messages(conversation.id, 1, remaining[-1].sequence)
                ) or any(
                    (conversation.id, message.id) not in messages
                    for message in remaining
                ):
                    skipped += 1
                    continue
                conversation_ids.append(conversation.id)
                break  # At most one history and <=100 replay documents per batch.
            record = RetentionPlan(
                self.ids.new_id(),
                tuple(image.id for image in selected),
                tuple(messages),
                policy.version,
                skipped,
                now,
                voice_ids=tuple(audio.id for audio in voices),
                advisory_ids=tuple(advisory_ids),
                conversation_ids=tuple(conversation_ids),
                chat_before=chat_before if conversation_ids else None,
            )
            for image in selected:
                uow.put_evidence(replace(image, status="purging", version=3))
            for audio in voices:
                uow.put_voice(
                    replace(
                        audio,
                        status="purging",
                        version=4 if audio.status == "transcribed" else 3,
                    )
                )
            uow.put_retention_plan(record)
            self._audit(uow, actor, "privacy.retention_planned", record.id)
            return record

        saved = self._mutate(
            actor,
            key,
            "privacy.retention",
            [expected_policy_version],
            plan,
            owner_only=True,
        )
        current = self._read(actor, lambda uow: uow.get_retention_plan(saved.id))
        if current is None:
            raise DomainError("invalid_storage", "Retention plan requires review", 503)
        if current.status == "complete":
            return current
        # External deletion is idempotent and outside retryable database transactions.
        for eid in current.evidence_ids:
            self.storage.retire(actor.seller_id, eid)
        for vid in current.voice_ids:
            self.storage.retire_voice(actor.seller_id, vid)

        def finalize(uow: UnitOfWork) -> RetentionPlan:
            record = uow.get_retention_plan(current.id)
            if record is None:
                raise DomainError(
                    "invalid_storage", "Retention plan requires review", 503
                )
            if record.status == "complete":
                return record
            eligible_conversations = []
            skipped_conversations = 0
            for cid in record.conversation_ids:
                conversation = uow.get_conversation(cid)
                cutoff = record.chat_before
                if conversation is None or cutoff is None:
                    continue
                recent = uow.list_messages(cid, 100, 0)
                if (
                    any(reply.ts > cutoff for reply in conversation.replies)
                    or (
                        len(recent) == 100
                        and uow.list_messages(cid, 1, recent[-1].sequence)
                    )
                    or any(message.ts > cutoff for message in recent)
                ):
                    skipped_conversations += 1
                    continue
                active = False
                for message in recent:
                    job = uow.get_job(message.run_id)
                    if (
                        job is not None
                        and job.status not in TERMINAL
                        and job.deadline > self.clock.now()
                    ):
                        active = True
                        break
                if active:
                    skipped_conversations += 1
                else:
                    eligible_conversations.append(cid)
            for eid in record.evidence_ids:
                uow.delete_private_record("evidence", eid)
            for vid in record.voice_ids:
                uow.delete_private_record("voice_assets", vid)
            for aid in record.advisory_ids:
                uow.delete_private_record("advisory_requests", aid)
            for cid, mid in record.messages:
                uow.delete_private_record("conversations/" + cid + "/messages", mid)
                uow.delete_private_record("message_refs", mid)
            for cid in eligible_conversations:
                assert record.chat_before is not None
                uow.retire_conversation_content(cid, record.chat_before)
            done = replace(
                record,
                status="complete",
                version=2,
                skipped_active=record.skipped_active + skipped_conversations,
            )
            uow.put_retention_plan(done)
            self._audit(uow, actor, "privacy.retention_completed", record.id)
            return done

        return self._mutate(
            actor,
            sha256(("retention:" + saved.id).encode()).hexdigest(),
            "privacy.retention_finalize",
            [saved.id],
            finalize,
            owner_only=True,
        )

    def status(self, sid: str, uid: str, rid: str) -> ErasureRequest:
        def read(uow: UnitOfWork) -> ErasureRequest:
            record = uow.get_erasure_request(identifier(rid))
            if record is None or record.requester_digest != self._digest(
                sid, uid, "requester"
            ):
                raise DomainError("not_found", "Erasure request not found", 404)
            return record

        return self.repo.run(identifier(sid), read)

    def advance(
        self, sid: str, uid: str, rid: str, key: str, expected_version: int
    ) -> ErasureRequest:
        self.require_human()
        if not self.enabled:
            raise DomainError("erasure_disabled", "Tenant erasure is not enabled", 403)
        identifier(key)
        key_hash = self._digest(sid, uid, "step:" + key)
        payload_hash = sha256(f"{rid}:{expected_version}".encode()).hexdigest()
        token = uuid4().hex

        def lease(uow: UnitOfWork) -> ErasureRequest:
            current = uow.get_erasure_request(identifier(rid))
            if current is None or current.requester_digest != self._digest(
                sid, uid, "requester"
            ):
                raise DomainError("not_found", "Erasure request not found", 404)
            for saved_key, saved_payload, version, phase in current.receipts:
                if saved_key == key_hash:
                    if saved_payload != payload_hash:
                        raise DomainError(
                            "idempotency_conflict", "Erasure step changed", 409
                        )
                    return replace(
                        current,
                        version=version,
                        phase=phase,
                        lease_token=None,
                        lease_until=None,
                    )
            if current.phase == "complete":
                return current
            if (
                current.version != expected_version
                or current.lease_until is not None
                and current.lease_until > self.clock.now()
            ):
                raise DomainError(
                    "stale_version", "Erasure step is already running or changed", 409
                )
            if self.clock.now() < current.ts + timedelta(seconds=15):
                raise DomainError(
                    "erasure_draining", "Wait for in-flight operations to drain", 409
                )
            leased = replace(
                current,
                version=current.version + 1,
                lease_token=token,
                lease_until=self.clock.now() + timedelta(seconds=120),
            )
            uow.put_erasure_request(leased)
            return leased

        record = self.repo.run(sid, lease)
        if record.lease_token != token:
            return record
        if record.phase in {"objects", "final_objects"}:
            finished = self.storage.erase_tenant_batch(sid)
            phase = (
                ("documents" if record.phase == "objects" else "complete")
                if finished
                else record.phase
            )
        else:
            phase = (
                "final_objects" if self.eraser.erase_batch(sid, rid) else "documents"
            )

        def finish(uow: UnitOfWork) -> ErasureRequest:
            current = uow.get_erasure_request(rid)
            if (
                current is None
                or current.lease_token != token
                or current.lease_until is None
                or current.lease_until <= self.clock.now()
            ):
                raise DomainError(
                    "stale_lease", "Erasure lease changed; query status and retry", 409
                )
            done = replace(
                current,
                phase=phase,
                version=current.version + 1,
                lease_token=None,
                lease_until=None,
                receipts=current.receipts
                + ((key_hash, payload_hash, current.version + 1, phase),),
            )
            uow.put_erasure_request(done)
            return done

        return self.repo.run(sid, finish)
