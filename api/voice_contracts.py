"""Untrusted transcription data is routed through the same text ingestion path."""

from typing import Literal, Protocol

from pydantic import BaseModel, ConfigDict, Field, StrictInt

from api.domain.jobs import Job, JobKind, JobOutcome, JobStatus
from api.domain.messages import Message
from api.domain.models import Actor, DomainError
from api.repo.base import UnitOfWork
from api.services.messages import MessageService
from api.services.voice import VoiceService


class Transcript(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(min_length=1, max_length=4000)
    language: Literal["en", "ur", "roman_ur"]
    confidence_bps: StrictInt = Field(ge=0, le=10000)


class VoiceTranscriber(Protocol):
    def transcribe(self, normalized_wav: bytes) -> Transcript:
        """AI gateway owns bounded provider calls, token budgets and prompt isolation."""
        ...


class TranscribeVoiceHandler:
    def __init__(
        self,
        voice: VoiceService,
        messages: MessageService,
        transcriber: VoiceTranscriber,
    ) -> None:
        self.voice, self.messages, self.transcriber = voice, messages, transcriber

    def execute(self, job: Job, actor: Actor, idempotency_key: str) -> JobOutcome:
        if job.kind != JobKind.TRANSCRIBE_VOICE:
            raise DomainError(
                "unsupported_job", "Voice transcription job required", 503
            )
        if job.target_id.startswith("voice-"):
            asset = self.voice.get(actor, job.target_id)
            if asset.purpose != "copilot" or asset.requester_uid != actor.uid:
                raise DomainError("not_found", "Seller voice question not found", 404)
            if asset.status != "transcribed":
                transcript = self.transcriber.transcribe(
                    self.voice.content(actor, asset.id)
                )
                if not isinstance(transcript, Transcript):
                    raise DomainError(
                        "invalid_transcript", "Typed transcript required", 503
                    )
                asset = self.voice.complete_question(
                    actor,
                    idempotency_key,
                    job,
                    transcript.text,
                    transcript.language,
                    transcript.confidence_bps,
                )
            return JobOutcome(
                JobStatus.SUCCEEDED
                if (asset.transcript_confidence_bps or 0) >= 9000
                else JobStatus.WAITING_HUMAN,
                asset.id,
            )

        def read(uow: UnitOfWork) -> Message:
            reference = uow.get_message_ref(job.target_id)
            message = (
                uow.get_message(reference.conversation_id, job.target_id)
                if reference is not None
                else None
            )
            if (
                message is None
                or message.type != "voice"
                or message.voice_id is None
                or message.run_id != job.id
            ):
                raise DomainError(
                    "invalid_storage", "Voice job binding requires review", 503
                )
            return message

        message = self.messages._read(actor, read)
        assert message.voice_id is not None
        transcript = self.transcriber.transcribe(
            self.voice.content(actor, message.voice_id)
        )
        if not isinstance(transcript, Transcript):
            raise DomainError("invalid_transcript", "Typed transcript required", 503)
        if transcript.confidence_bps < 9000:
            return JobOutcome(JobStatus.WAITING_HUMAN, message.id)
        sales = self.messages.ingest_text(
            actor,
            idempotency_key,
            message.conversation_id,
            "transcript-" + message.id[:64],
            transcript.text,
            source_voice=message.id,
        )
        return JobOutcome(JobStatus.SUCCEEDED, sales.id)
