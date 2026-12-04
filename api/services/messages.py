"""Authenticated synthetic channel ingestion; customer text never selects tools."""

import json
from dataclasses import replace
from hashlib import sha256

from api.domain.jobs import Job, JobKind
from api.domain.messages import (
    Conversation,
    ConversationReply,
    Message,
    MessageRef,
    validate_text,
)
from api.domain.models import Actor, DomainError, identifier, integer
from api.domain.sales import confirmation_token
from api.interfaces import Clock, IdGenerator
from api.repo.base import Repository, UnitOfWork
from api.security.sealed_text import SealedTextVault
from api.services.commerce import CommerceService
from api.services.execution import current_fence
from api.services.intake import IntakeService
from api.services.jobs import JobService


class MessageService(CommerceService):
    def __init__(
        self,
        repo: Repository,
        jobs: JobService,
        clock: Clock | None = None,
        ids: IdGenerator | None = None,
        *,
        demo_enabled: bool = False,
        intake: IntakeService | None = None,
        allowed_seller: str | None = None,
        text_vault: SealedTextVault | None = None,
    ) -> None:
        if jobs.repo is not repo:
            raise ValueError("Messages and jobs must share a repository")
        super().__init__(repo, clock, ids, demo_enabled=demo_enabled)
        self.jobs = jobs
        self.intake = intake
        self.allowed_seller = allowed_seller
        self.text_vault = text_vault

    def _simulation(self, actor: Actor | None = None) -> None:
        if not self.demo_enabled:
            raise DomainError(
                "simulation_disabled", "Simulated message intake is disabled", 403
            )
        if self.allowed_seller is not None and (
            actor is None or actor.seller_id != self.allowed_seller
        ):
            raise DomainError(
                "simulation_disabled",
                "Chat simulator is restricted to the configured demo seller",
                403,
            )

    def open_simulated_conversation(
        self, actor: Actor, key: str, cid: str, customer_id: str
    ) -> Conversation:
        self._simulation(actor)
        identifier(cid)
        identifier(customer_id)

        def change(uow: UnitOfWork) -> Conversation:
            existing = uow.get_conversation(cid)
            if existing is not None:
                if existing.customer_id != customer_id:
                    raise DomainError(
                        "conversation_conflict", "Conversation customer differs", 409
                    )
                return existing
            conversation = Conversation(cid, customer_id, self.clock.now())
            uow.put_conversation(conversation)
            self._audit(uow, actor, "conversation.simulated", cid)
            return conversation

        result = self._mutate(
            actor, key, "conversations.open", [cid, customer_id], change
        )
        return self._display_conversation(actor, result)

    def ingest_text(
        self,
        actor: Actor,
        key: str,
        cid: str,
        client_message_id: str,
        text: str,
        *,
        source_voice: str | None = None,
    ) -> Job:
        if source_voice is None:
            self._simulation(actor)
        elif current_fence.get() is None:
            raise DomainError(
                "job_required", "Transcripts require a fenced voice job", 403
            )
        identifier(cid)
        identifier(client_message_id)
        validate_text(text)
        mid = sha256(
            json.dumps([actor.seller_id, cid, client_message_id]).encode()
        ).hexdigest()
        run_id = sha256(("sales_message:" + mid).encode()).hexdigest()
        sealed = (
            self.text_vault.seal(actor.seller_id, mid, "message-text", text)
            if self.text_vault is not None
            else None
        )

        def change(uow: UnitOfWork) -> Job:
            if source_voice is not None:
                fence = current_fence.get()
                assert fence is not None
                source = uow.get_message(cid, identifier(source_voice))
                bound = uow.get_job(fence.job_id)
                if (
                    source is None
                    or source.type != "voice"
                    or source.run_id != fence.job_id
                    or bound is None
                    or bound.kind != JobKind.TRANSCRIBE_VOICE
                    or bound.target_id != source.id
                    or source.conversation_id != cid
                ):
                    raise DomainError("job_fenced", "Transcript binding changed", 409)
            conversation = uow.get_conversation(cid)
            if conversation is None:
                raise DomainError("not_found", "Conversation not found", 404)
            existing = uow.get_message(cid, mid)
            if existing is not None:
                if existing.type != "text" or (
                    existing.client_message_id,
                    self._display_message(actor, existing).text,
                ) != (
                    client_message_id,
                    text,
                ):
                    raise DomainError(
                        "message_conflict",
                        "Client message ID reused with different content",
                        409,
                    )
                job = uow.get_job(existing.run_id)
                reference = uow.get_message_ref(mid)
                if (
                    job is None
                    or job.kind != JobKind.SALES_MESSAGE
                    or job.target_id != mid
                    or job.target_version != existing.version
                    or existing.conversation_id != cid
                    or existing.sequence >= conversation.version
                    or reference is None
                    or reference.conversation_id != cid
                ):
                    raise DomainError(
                        "invalid_storage", "Message job requires review", 503
                    )
                return job
            if uow.get_message_ref(mid) is not None:
                raise DomainError(
                    "invalid_storage", "Message reference requires review", 503
                )
            job = self.jobs.stage_job(uow, actor, run_id, JobKind.SALES_MESSAGE, mid, 1)
            message = Message(
                mid,
                cid,
                client_message_id,
                "Encrypted customer message" if sealed is not None else text,
                self.clock.now(),
                conversation.version,
                run_id,
                private_text_sealed=sealed,
                confirmed_quote=confirmation_token(text),
            )
            uow.put_message(message)
            uow.put_message_ref(MessageRef(mid, cid))
            uow.put_conversation(
                replace(conversation, version=conversation.version + 1)
            )
            self._audit(uow, actor, "message.received", mid)
            return job

        payload = [client_message_id, text]
        if source_voice is not None:
            payload.append(source_voice)
        return self._mutate(actor, key, "messages.ingest:" + cid, payload, change)

    def load_job_message(self, actor: Actor, job: Job) -> tuple[Conversation, Message]:
        self._simulation(actor)

        def read(uow: UnitOfWork) -> tuple[Conversation, Message]:
            stored = uow.get_job(job.id)
            if stored is None:
                raise DomainError("not_found", "Message job not found", 404)
            if job.kind != JobKind.SALES_MESSAGE or (
                stored.kind,
                stored.target_id,
                stored.target_version,
            ) != (job.kind, job.target_id, job.target_version):
                raise DomainError("invalid_job", "Sales message job required", 409)
            reference = uow.get_message_ref(job.target_id)
            if reference is None:
                raise DomainError("invalid_storage", "Message reference missing", 503)
            conversation = uow.get_conversation(reference.conversation_id)
            message = uow.get_message(reference.conversation_id, job.target_id)
            if (
                conversation is None
                or message is None
                or message.run_id != job.id
                or message.version != job.target_version
                or message.sequence >= conversation.version
            ):
                raise DomainError(
                    "invalid_storage", "Message context requires review", 503
                )
            return conversation, self._display_message(actor, message)

        return self._read(actor, read)

    def _display_message(self, actor: Actor, message: Message) -> Message:
        if message.private_text_sealed is None:
            return message
        if self.text_vault is None:
            raise DomainError(
                "message_key_required",
                "Encrypted conversation access is not configured",
                503,
            )
        return replace(
            message,
            text=self.text_vault.open(
                actor.seller_id, message.id, "message-text", message.private_text_sealed
            ),
        )

    def ingest_voice(
        self, actor: Actor, key: str, cid: str, client_message_id: str, vid: str
    ) -> Job:
        self._simulation(actor)
        for value in (cid, client_message_id, vid):
            identifier(value)
        mid = sha256(
            json.dumps([actor.seller_id, cid, client_message_id]).encode()
        ).hexdigest()
        rid = sha256(("transcribe_voice:" + mid).encode()).hexdigest()

        def change(uow: UnitOfWork) -> Job:
            conversation = self._conversation(uow, cid)
            previous = uow.get_message(cid, mid)
            if previous is not None:
                if previous.type != "voice" or previous.voice_id != vid:
                    raise DomainError(
                        "message_conflict",
                        "Client message ID reused with different content",
                        409,
                    )
                job = uow.get_job(previous.run_id)
                reference = uow.get_message_ref(mid)
                if (
                    job is None
                    or job.kind != JobKind.TRANSCRIBE_VOICE
                    or job.target_id != mid
                    or reference is None
                    or reference.conversation_id != cid
                ):
                    raise DomainError(
                        "invalid_storage", "Voice message job requires review", 503
                    )
                return job
            audio = uow.get_voice(vid)
            if (
                audio is None
                or audio.purpose != "customer"
                or audio.status != "ready"
                or audio.conversation_id != cid
            ):
                raise DomainError("not_found", "Conversation voice note not found", 404)
            if uow.get_message_ref(mid) is not None:
                raise DomainError(
                    "invalid_storage", "Message reference requires review", 503
                )
            job = self.jobs.stage_job(uow, actor, rid, JobKind.TRANSCRIBE_VOICE, mid, 1)
            message = Message(
                mid,
                cid,
                client_message_id,
                "Voice note",
                self.clock.now(),
                conversation.version,
                rid,
                type="voice",
                voice_id=vid,
            )
            uow.put_message(message)
            uow.put_message_ref(MessageRef(mid, cid))
            uow.put_conversation(
                replace(conversation, version=conversation.version + 1)
            )
            self._audit(uow, actor, "message.voice_received", mid)
            return job

        return self._mutate(
            actor,
            key,
            "messages.ingest:" + cid,
            [client_message_id, "voice", vid],
            change,
        )

    def ingest_product_photo(
        self, actor: Actor, key: str, cid: str, client_message_id: str, evidence_id: str
    ) -> Job:
        self._simulation(actor)
        for value in (cid, client_message_id, evidence_id):
            identifier(value)
        mid = sha256(
            json.dumps([actor.seller_id, cid, client_message_id]).encode()
        ).hexdigest()
        rid = sha256(("sales_message:" + mid).encode()).hexdigest()

        def change(uow: UnitOfWork) -> Job:
            from api.services.evidence import EvidenceService

            conversation = self._conversation(uow, cid)
            image = EvidenceService._evidence(uow, actor, evidence_id)
            if image.status != "ready":
                raise DomainError("evidence_pending", "Product photo is not ready", 409)
            previous = uow.get_message(cid, mid)
            if previous is not None:
                job = uow.get_job(previous.run_id)
                reference = uow.get_message_ref(mid)
                if (
                    previous.type != "product_photo"
                    or previous.evidence_id != evidence_id
                ):
                    raise DomainError(
                        "message_conflict",
                        "Client message ID reused with different content",
                        409,
                    )
                if (
                    job is None
                    or job.kind != JobKind.SALES_MESSAGE
                    or job.target_id != mid
                    or reference is None
                    or reference.conversation_id != cid
                ):
                    raise DomainError(
                        "invalid_storage", "Product photo job requires review", 503
                    )
                return job
            if uow.get_message_ref(mid) is not None:
                raise DomainError(
                    "invalid_storage", "Message reference requires review", 503
                )
            job = self.jobs.stage_job(uow, actor, rid, JobKind.SALES_MESSAGE, mid, 1)
            message = Message(
                mid,
                cid,
                client_message_id,
                "Product photo",
                self.clock.now(),
                conversation.version,
                rid,
                type="product_photo",
                evidence_id=evidence_id,
            )
            uow.put_message(message)
            uow.put_message_ref(MessageRef(mid, cid))
            uow.put_conversation(
                replace(conversation, version=conversation.version + 1)
            )
            self._audit(uow, actor, "message.product_photo_received", mid)
            return job

        return self._mutate(
            actor,
            key,
            "messages.ingest:" + cid,
            [client_message_id, "product_photo", evidence_id],
            change,
        )

    def ingest_image(
        self,
        actor: Actor,
        key: str,
        cid: str,
        client_message_id: str,
        oid: str,
        eid: str,
        expected_version: int,
    ) -> Job:
        self._simulation(actor)
        intake = self.intake
        if intake is None:
            raise DomainError(
                "intake_unavailable", "Private receipt intake is not configured", 503
            )
        for value in (cid, client_message_id, oid, eid):
            identifier(value)
        mid = sha256(
            json.dumps([actor.seller_id, cid, client_message_id]).encode()
        ).hexdigest()

        def change(uow: UnitOfWork) -> Job:
            conversation = self._conversation(uow, cid)
            existing = uow.get_message(cid, mid)
            if existing is not None:
                if (
                    existing.type,
                    existing.evidence_id,
                    existing.order_id,
                    existing.order_version,
                ) != ("image", eid, oid, expected_version):
                    raise DomainError(
                        "message_conflict",
                        "Client message ID reused with different content",
                        409,
                    )
                job = uow.get_job(existing.run_id)
                reference = uow.get_message_ref(mid)
                submission = (
                    uow.get_receipt_submission(job.target_id)
                    if job is not None
                    else None
                )
                if (
                    job is None
                    or job.kind != JobKind.EXTRACT_RECEIPT
                    or submission is None
                    or (
                        submission.order_id,
                        submission.evidence_id,
                        submission.expected_order_version,
                    )
                    != (oid, eid, expected_version)
                    or reference is None
                    or reference.conversation_id != cid
                    or existing.sequence >= conversation.version
                ):
                    raise DomainError(
                        "invalid_storage", "Receipt message job is missing", 503
                    )
                return job
            order = self._order(uow, oid, expected_version)
            if order.customer_id != conversation.customer_id:
                raise DomainError("not_found", "Customer order not found", 404)
            if uow.get_message_ref(mid) is not None:
                raise DomainError(
                    "invalid_storage", "Message reference requires review", 503
                )
            job = intake.stage_receipt(uow, actor, oid, eid, expected_version)
            message = Message(
                mid,
                cid,
                client_message_id,
                "Receipt image",
                self.clock.now(),
                conversation.version,
                job.id,
                type="image",
                evidence_id=eid,
                order_id=oid,
                order_version=expected_version,
            )
            uow.put_message(message)
            uow.put_message_ref(MessageRef(mid, cid))
            uow.put_conversation(
                replace(conversation, version=conversation.version + 1)
            )
            from api.services.graph_events import record_receipt_message

            record_receipt_message(uow, order, cid, mid, eid, message.ts)
            self._audit(uow, actor, "message.receipt_received", mid)
            return job

        return self._mutate(
            actor,
            key,
            "messages.ingest:" + cid,
            [client_message_id, "image", oid, eid, expected_version],
            change,
        )

    @staticmethod
    def _conversation(uow: UnitOfWork, cid: str) -> Conversation:
        conversation = uow.get_conversation(identifier(cid))
        if conversation is None:
            raise DomainError("not_found", "Conversation not found", 404)
        return conversation

    def get_conversation(self, actor: Actor, cid: str) -> Conversation:
        return self._display_conversation(
            actor, self._read(actor, lambda uow: self._conversation(uow, cid))
        )

    def _display_conversation(
        self, actor: Actor, conversation: Conversation
    ) -> Conversation:
        replies = []
        for reply in conversation.replies:
            if reply.private_text_sealed is not None:
                if self.text_vault is None:
                    raise DomainError(
                        "message_key_required",
                        "Encrypted conversation access is not configured",
                        503,
                    )
                rid = sha256(
                    json.dumps([conversation.id, reply.id]).encode()
                ).hexdigest()
                text = self.text_vault.open(
                    actor.seller_id, rid, "seller-reply", reply.private_text_sealed
                )
                reply = replace(reply, text=text, private_text_sealed=None)
            replies.append(reply)
        latest = conversation.sales_reply
        if (
            conversation.replies
            and conversation.replies[-1].private_text_sealed is not None
        ):
            latest = replies[-1].text
        return replace(conversation, replies=tuple(replies), sales_reply=latest)

    def set_takeover(
        self,
        actor: Actor,
        key: str,
        cid: str,
        expected_version: int,
        enabled: bool,
        reason: str,
    ) -> Conversation:
        self.require_human()
        self._simulation(actor)
        validate_text(reason)
        integer(expected_version, minimum=1)
        if type(enabled) is not bool:
            raise DomainError("invalid_takeover", "Boolean takeover required", 422)

        def change(uow: UnitOfWork) -> Conversation:
            from api.domain.sales import SalesState

            current = self._conversation(uow, cid)
            self._display_conversation(actor, current)
            if current.version != expected_version:
                raise DomainError(
                    "version_conflict",
                    "Refresh the conversation before changing takeover",
                    409,
                )
            previous = SalesState.model_validate_json(current.sales_state or "{}")
            state = SalesState(
                language=previous.language, processed_sequence=current.version - 1
            )
            updated = replace(
                current,
                version=current.version + 1,
                human_takeover=enabled,
                handoff_reason="seller" if enabled else None,
                sales_state=state.model_dump_json(),
            )
            uow.put_conversation(updated)
            self._audit(
                uow,
                actor,
                "conversation.takeover" if enabled else "conversation.resumed",
                cid,
            )
            return updated

        result = self._mutate(
            actor,
            key,
            "conversation.takeover:" + cid,
            [expected_version, enabled, reason],
            change,
        )
        return self._display_conversation(actor, result)

    def reply_as_human(
        self, actor: Actor, key: str, cid: str, expected_version: int, text: str
    ) -> Conversation:
        self.require_human()
        self._simulation(actor)
        validate_text(text)

        def change(uow: UnitOfWork) -> Conversation:
            current = self._conversation(uow, cid)
            self._display_conversation(actor, current)
            if current.version != expected_version or not current.human_takeover:
                raise DomainError(
                    "takeover_required",
                    "Refresh and take over this conversation before replying",
                    409,
                )
            rid = sha256(
                json.dumps([actor.seller_id, cid, key, "human"]).encode()
            ).hexdigest()
            bound_id = sha256(json.dumps([cid, rid]).encode()).hexdigest()
            sealed = (
                self.text_vault.seal(actor.seller_id, bound_id, "seller-reply", text)
                if self.text_vault is not None
                else None
            )
            stored_text = "Encrypted seller reply" if sealed is not None else text
            reply = ConversationReply(
                rid,
                stored_text,
                "human",
                self.clock.now(),
                rid,
                private_text_sealed=sealed,
            )
            updated = replace(
                current,
                version=current.version + 1,
                replies=(*current.replies, reply),
                sales_reply=stored_text,
            )
            uow.put_conversation(updated)
            self._audit(uow, actor, "conversation.human_replied", cid)
            return updated

        result = self._mutate(
            actor, key, "conversation.reply:" + cid, [expected_version, text], change
        )
        return self._display_conversation(actor, result)

    def list_conversations(
        self, actor: Actor, *, limit: int = 50, cursor: str | None = None
    ) -> list[Conversation]:
        self._page(limit, cursor)
        return [
            self._display_conversation(actor, item)
            for item in self._read(
                actor, lambda uow: uow.list_conversations(limit, cursor)
            )
        ]

    def list_messages(
        self, actor: Actor, cid: str, *, limit: int = 50, cursor: str | None = None
    ) -> list[Message]:
        self._page(limit, cursor)

        def read(uow: UnitOfWork) -> list[Message]:
            conversation = self._conversation(uow, cid)
            sequence = 0
            if cursor is not None:
                previous = uow.get_message(cid, cursor)
                if previous is None:
                    raise DomainError(
                        "invalid_cursor",
                        "Message cursor is not in this conversation",
                        422,
                    )
                sequence = previous.sequence
                if sequence >= conversation.version:
                    raise DomainError(
                        "invalid_storage", "Message sequence requires review", 503
                    )
            messages = uow.list_messages(cid, limit, sequence)
            for message in messages:
                if (
                    message.conversation_id != cid
                    or not sequence < message.sequence < conversation.version
                ):
                    raise DomainError(
                        "invalid_storage", "Message sequence requires review", 503
                    )
                sequence = message.sequence
            return [self._display_message(actor, message) for message in messages]

        return self._read(actor, read)
