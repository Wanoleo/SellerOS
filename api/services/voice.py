"""Validated, normalized PCM voice notes. Models/transcribers are separate adapters."""

import wave
from dataclasses import replace
from hashlib import sha256
from io import BytesIO
from uuid import uuid4

from api.domain.jobs import Job, JobKind
from api.domain.models import Actor, DomainError, identifier
from api.domain.voice import MAX_VOICE_BYTES, VoiceAsset, voice_key
from api.interfaces import Clock
from api.repo.base import Repository, UnitOfWork
from api.security.evidence_storage import EvidenceStorage
from api.security.redaction import redact_report_question
from api.security.sealed_text import SealedTextVault
from api.services.commerce import CommerceService
from api.services.execution import current_fence
from api.services.jobs import JobService


def normalize_wave(data: bytes, mime: str) -> tuple[bytes, int]:
    if len(data) > MAX_VOICE_BYTES:
        raise DomainError("voice_too_large", "Voice note exceeds one MiB", 413)
    if (
        mime.split(";", 1)[0].strip().lower() not in {"audio/wav", "audio/x-wav"}
        or not data.startswith(b"RIFF")
        or data[8:12] != b"WAVE"
    ):
        raise DomainError("invalid_voice", "A PCM WAV voice note is required", 422)
    try:
        with wave.open(BytesIO(data), "rb") as source:
            frames = source.getnframes()
            if (
                source.getnchannels() != 1
                or source.getsampwidth() != 2
                or source.getframerate() != 16000
                or source.getcomptype() != "NONE"
                or not 0 < frames <= 480000
            ):
                raise DomainError(
                    "invalid_voice", "Use mono 16-bit 16 kHz PCM, up to 30 seconds", 422
                )
            samples = source.readframes(frames)
            if len(samples) != frames * 2:
                raise DomainError("invalid_voice", "Truncated voice data", 422)
        output = BytesIO()
        with wave.open(output, "wb") as normalized:
            normalized.setparams((1, 2, 16000, frames, "NONE", "not compressed"))
            normalized.writeframes(samples)
        return output.getvalue(), frames
    except (wave.Error, EOFError, ValueError) as exc:
        raise DomainError("invalid_voice", "Invalid PCM voice note", 422) from exc


class VoiceService(CommerceService):
    def __init__(
        self,
        repo: Repository,
        storage: EvidenceStorage,
        clock: Clock | None = None,
        *,
        question_vault: SealedTextVault | None = None,
    ) -> None:
        super().__init__(repo, clock=clock)
        self.storage = storage
        self.question_vault = question_vault

    def get(self, actor: Actor, vid: str) -> VoiceAsset:
        def read(uow: UnitOfWork) -> VoiceAsset:
            record = uow.get_voice(identifier(vid))
            if record is None:
                raise DomainError("not_found", "Voice note not found", 404)
            if record.purpose == "copilot" and record.requester_uid != actor.uid:
                raise DomainError("not_found", "Voice note not found", 404)
            if record.file_ref != voice_key(actor.seller_id, vid):
                raise DomainError("invalid_storage", "Voice scope requires review", 503)
            return record

        return self._read(actor, read)

    def upload(
        self,
        actor: Actor,
        key: str,
        cid: str,
        data: bytes,
        mime: str,
        *,
        _question: bool = False,
    ) -> VoiceAsset:
        identifier(cid)
        normalized, frames = normalize_wave(data, mime)
        original_hash, normalized_hash = (
            sha256(data).hexdigest(),
            sha256(normalized).hexdigest(),
        )

        def accept(uow: UnitOfWork) -> VoiceAsset:
            if not _question and uow.get_conversation(cid) is None:
                raise DomainError("not_found", "Conversation not found", 404)
            vid = "voice-" + uuid4().hex
            record = VoiceAsset(
                vid,
                cid,
                voice_key(actor.seller_id, vid),
                original_hash,
                normalized_hash,
                len(normalized),
                frames,
                self.clock.now(),
                purpose="copilot" if _question else "customer",
                requester_uid=actor.uid if _question else None,
            )
            uow.put_voice(record)
            self._audit(uow, actor, "voice.accepted", vid)
            return record

        accepted = self._mutate(
            actor, key, "voice.upload:" + cid, [original_hash, normalized_hash], accept
        )
        current = self.get(actor, accepted.id)
        if current.status in {"ready", "transcribed"}:
            return current
        if current.status == "purging":
            raise DomainError("voice_expiring", "Voice note is expiring", 409)
        self.storage.put_voice(actor.seller_id, current.id, normalized)
        if (
            sha256(
                self.storage.read_voice(actor.seller_id, current.id, current.size)
            ).hexdigest()
            != current.sha256
        ):
            raise DomainError("invalid_storage", "Voice integrity check failed", 503)

        def finalize(uow: UnitOfWork) -> VoiceAsset:
            stored = uow.get_voice(current.id)
            if stored is None:
                raise DomainError("not_found", "Voice note not found", 404)
            if stored.status == "ready":
                return stored
            ready = replace(stored, status="ready", version=2)
            uow.put_voice(ready)
            self._audit(uow, actor, "voice.ready", ready.id)
            return ready

        return self._mutate(
            actor,
            sha256(("voice.ready:" + current.id).encode()).hexdigest(),
            "voice.finalize",
            [current.id],
            finalize,
        )

    def content(self, actor: Actor, vid: str) -> bytes:
        record = self.get(actor, vid)
        if record.status not in {"ready", "transcribed"}:
            raise DomainError("voice_pending", "Voice note is not ready", 409)
        payload = self.storage.read_voice(actor.seller_id, vid, record.size)
        if len(payload) != record.size or sha256(payload).hexdigest() != record.sha256:
            raise DomainError("invalid_storage", "Voice integrity check failed", 503)
        self.authorize(actor)
        return payload

    def upload_question(
        self, actor: Actor, key: str, data: bytes, mime: str
    ) -> VoiceAsset:
        self.require_human()
        if self.question_vault is None:
            raise DomainError(
                "voice_unavailable", "Encrypted seller voice is not configured", 503
            )
        cid = "copilot-" + sha256(actor.uid.encode()).hexdigest()
        return self.upload(actor, key, cid, data, mime, _question=True)

    def queue_question(self, actor: Actor, key: str, vid: str, jobs: JobService) -> Job:
        self.require_human()
        if jobs.repo is not self.repo:
            raise ValueError("Voice and jobs must share a repository")
        rid = sha256(("copilot-voice:" + vid).encode()).hexdigest()

        def change(uow: UnitOfWork) -> Job:
            record = uow.get_voice(identifier(vid))
            if (
                record is None
                or record.purpose != "copilot"
                or record.requester_uid != actor.uid
                or record.status not in {"ready", "transcribed"}
            ):
                raise DomainError("not_found", "Seller voice question not found", 404)
            return jobs.stage_job(uow, actor, rid, JobKind.TRANSCRIBE_VOICE, vid, 2)

        return self._mutate(actor, key, "copilot.voice.queue", [vid], change)

    def complete_question(
        self,
        actor: Actor,
        key: str,
        job: Job,
        text: str,
        language: str,
        confidence: int,
    ) -> VoiceAsset:
        if self.question_vault is None or current_fence.get() is None:
            raise DomainError(
                "job_required", "Fenced encrypted transcription required", 403
            )
        text = redact_report_question(text)
        sealed = self.question_vault.seal(
            actor.seller_id, job.target_id, "copilot", text
        )

        def change(uow: UnitOfWork) -> Job:
            record = uow.get_voice(job.target_id)
            fence = current_fence.get()
            assert fence is not None
            bound = uow.get_job(fence.job_id)
            if (
                record is None
                or record.purpose != "copilot"
                or record.requester_uid != actor.uid
                or bound is None
                or bound.kind != JobKind.TRANSCRIBE_VOICE
                or bound.target_id != record.id
                or bound.target_version != 2
            ):
                raise DomainError(
                    "job_fenced", "Question transcription binding changed", 409
                )
            if record.status == "transcribed":
                return bound
            if record.status != "ready":
                raise DomainError("voice_pending", "Question audio is not ready", 409)
            updated = replace(
                record,
                status="transcribed",
                version=3,
                transcript_sealed=sealed,
                transcript_language=language,
                transcript_confidence_bps=confidence,
            )
            uow.put_voice(updated)
            self._audit(uow, actor, "copilot.voice_transcribed", record.id)
            return bound

        self._mutate(
            actor,
            key,
            "copilot.voice.complete",
            [job.target_id, language, confidence, sha256(text.encode()).hexdigest()],
            change,
        )
        return self.get(actor, job.target_id)

    def question(self, actor: Actor, vid: str) -> dict[str, object]:
        record = self.get(actor, vid)
        if record.purpose != "copilot" or record.requester_uid != actor.uid:
            raise DomainError("not_found", "Seller question not found", 404)
        if (
            record.status != "transcribed"
            or record.transcript_sealed is None
            or self.question_vault is None
        ):
            raise DomainError(
                "transcription_pending", "Question transcription is not ready", 409
            )
        return {
            "voice_id": record.id,
            "text": self.question_vault.open(
                actor.seller_id, record.id, "copilot", record.transcript_sealed
            ),
            "language": record.transcript_language,
            "confidence_bps": record.transcript_confidence_bps,
            "requires_review": True,
        }
