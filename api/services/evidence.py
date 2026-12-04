from dataclasses import replace
from hashlib import sha256

from api.domain.evidence import Evidence, object_key
from api.domain.models import Actor, DomainError, identifier
from api.interfaces import Clock, IdGenerator
from api.repo.base import Repository, UnitOfWork
from api.security.evidence_storage import EvidenceStorage
from api.services.commerce import CommerceService
from api.services.image_validation import prepare_image


class EvidenceService(CommerceService):
    def __init__(
        self,
        repo: Repository,
        storage: EvidenceStorage,
        clock: Clock | None = None,
        ids: IdGenerator | None = None,
    ) -> None:
        super().__init__(repo, clock, ids)
        self.storage = storage

    @staticmethod
    def _evidence(uow: UnitOfWork, actor: Actor, eid: str) -> Evidence:
        record = uow.get_evidence(identifier(eid))
        if record is None:
            raise DomainError("not_found", "Evidence not found", 404)
        if record.file_ref != object_key(actor.seller_id, eid):
            raise DomainError("invalid_storage", "Evidence scope requires review", 503)
        return record

    def get_evidence(self, actor: Actor, eid: str) -> Evidence:
        return self._read(actor, lambda uow: self._evidence(uow, actor, eid))

    def upload(self, actor: Actor, key: str, data: bytes, mime: str) -> Evidence:
        self.authorize(actor)
        prepared = prepare_image(data, mime)

        def accept(uow: UnitOfWork) -> Evidence:
            eid = self.ids.new_id()
            if uow.get_evidence(eid) is not None:
                raise DomainError(
                    "id_collision", "Evidence identifier already exists", 409
                )
            record = Evidence(
                eid,
                object_key(actor.seller_id, eid),
                prepared.sha256,
                prepared.display_sha256,
                prepared.dhash,
                prepared.original_mime_type,
                prepared.original_size,
                len(prepared.display),
                prepared.width,
                prepared.height,
                prepared.had_exif,
                self.clock.now(),
                metadata_anomaly=prepared.metadata_anomaly,
            )
            uow.put_evidence(record)
            self._audit(uow, actor, "evidence.accepted", eid)
            return record

        accepted = self._mutate(
            actor,
            key,
            "evidence.upload",
            [prepared.sha256, prepared.original_mime_type, prepared.display_sha256],
            accept,
        )
        current = self.get_evidence(actor, accepted.id)
        if current.status == "purging":
            raise DomainError(
                "evidence_expiring", "Evidence is scheduled for retention deletion", 409
            )
        if current.status == "ready":
            return current
        # Storage calls are deliberately outside transaction callbacks/retries.
        self.storage.put(actor.seller_id, current.id, prepared.display)
        stored = self.storage.read(actor.seller_id, current.id, current.display_size)
        if (
            len(stored) != current.display_size
            or sha256(stored).hexdigest() != current.display_sha256
        ):
            raise DomainError("invalid_storage", "Evidence integrity check failed", 503)

        def finalize(uow: UnitOfWork) -> Evidence:
            record = self._evidence(uow, actor, current.id)
            if record.status == "ready":
                return record
            ready = replace(record, status="ready", version=2)
            uow.put_evidence(ready)
            self._audit(uow, actor, "evidence.ready", ready.id)
            return ready

        return self._mutate(
            actor,
            sha256(("evidence.ready:" + current.id).encode()).hexdigest(),
            "evidence.finalize",
            [current.id],
            finalize,
        )

    def get_content(self, actor: Actor, eid: str) -> bytes:
        record = self.get_evidence(actor, eid)
        if record.status != "ready":
            raise DomainError("evidence_pending", "Evidence upload is not ready", 409)
        data = self.storage.read(actor.seller_id, eid, record.display_size)
        if (
            len(data) != record.display_size
            or sha256(data).hexdigest() != record.display_sha256
        ):
            raise DomainError("invalid_storage", "Evidence integrity check failed", 503)
        self.authorize(actor)
        return data
