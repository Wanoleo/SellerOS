from dataclasses import dataclass, replace
from datetime import datetime

from api.domain.models import DomainError, identifier, integer
from api.domain.payments import digest
from api.domain.reservations import utc

MAX_VOICE_BYTES = 1_048_576


def voice_key(sid: str, vid: str) -> str:
    identifier(sid)
    identifier(vid)
    if not vid.startswith("voice-"):
        raise DomainError("invalid_voice", "Invalid voice identifier", 422)
    return f"sellers/{sid}/voice/{vid}/normalized.wav"


@dataclass(frozen=True)
class VoiceAsset:
    id: str
    conversation_id: str
    file_ref: str
    original_sha256: str
    sha256: str
    size: int
    frames: int
    received_at: datetime
    status: str = "pending"
    version: int = 1
    purpose: str = "customer"
    requester_uid: str | None = None
    transcript_sealed: str | None = None
    transcript_language: str | None = None
    transcript_confidence_bps: int | None = None

    def __post_init__(self) -> None:
        identifier(self.conversation_id)
        parts = self.file_ref.split("/")
        if len(parts) != 5 or self.file_ref != voice_key(parts[1], self.id):
            raise DomainError("invalid_voice", "Invalid voice scope", 422)
        digest(self.original_sha256)
        digest(self.sha256)
        integer(self.size, minimum=1)
        integer(self.frames, minimum=1)
        utc(self.received_at)
        if self.purpose not in {"customer", "copilot"}:
            raise DomainError("invalid_voice", "Known voice purpose required", 422)
        if self.purpose == "copilot":
            if self.requester_uid is None:
                raise DomainError("invalid_voice", "Question requester required", 422)
            identifier(self.requester_uid)
        elif self.requester_uid is not None or self.transcript_sealed is not None:
            raise DomainError(
                "invalid_voice", "Customer voice cannot carry a seller question", 422
            )
        if self.transcript_sealed is not None:
            if (
                self.purpose != "copilot"
                or not 1 <= len(self.transcript_sealed) <= 32000
                or self.transcript_language not in {"en", "ur", "roman_ur"}
                or self.transcript_confidence_bps is None
            ):
                raise DomainError(
                    "invalid_voice",
                    "Complete bounded question transcript required",
                    422,
                )
            integer(self.transcript_confidence_bps)
            if self.transcript_confidence_bps > 10000 or (
                self.status,
                self.version,
            ) not in {("transcribed", 3), ("purging", 4)}:
                raise DomainError(
                    "invalid_voice", "Invalid transcript confidence or state", 422
                )
        elif (
            self.transcript_language is not None
            or self.transcript_confidence_bps is not None
            or self.status == "transcribed"
            or self.version == 4
        ):
            raise DomainError("invalid_voice", "Transcript fields must agree", 422)
        if (
            self.size > MAX_VOICE_BYTES
            or self.frames > 480000
            or (self.status, self.version)
            not in {
                ("pending", 1),
                ("ready", 2),
                ("purging", 3),
                ("transcribed", 3),
                ("purging", 4),
            }
        ):
            raise DomainError("invalid_voice", "Invalid bounded voice asset", 422)


def check_voice_update(old: VoiceAsset | None, new: VoiceAsset) -> None:
    if old is None and new.status == "pending" and new.version == 1:
        return
    if old is not None and (
        old.status == "pending"
        and replace(old, status="ready", version=2) == new
        or old.status in {"pending", "ready"}
        and replace(old, status="purging", version=3) == new
    ):
        return
    if old is not None and old.purpose == "copilot":
        if (
            old.status == "ready"
            and new.status == "transcribed"
            and replace(
                old,
                status="transcribed",
                version=3,
                transcript_sealed=new.transcript_sealed,
                transcript_language=new.transcript_language,
                transcript_confidence_bps=new.transcript_confidence_bps,
            )
            == new
        ):
            return
        if (
            old.status == "transcribed"
            and replace(old, status="purging", version=4) == new
        ):
            return
    raise DomainError("immutable_voice", "Voice asset metadata is immutable", 409)
