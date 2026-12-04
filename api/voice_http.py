from dataclasses import asdict
from hashlib import sha256
from typing import Annotated

from fastapi import APIRouter, Body, Depends, Header, Request, Response

from api.backend_http import Key, Who
from api.domain.models import DomainError
from api.http import job_service
from api.services.jobs import JobService
from api.services.voice import VoiceService

router = APIRouter(prefix="/sellers/{sid}")


def voice_service(request: Request) -> VoiceService:
    result: VoiceService | None = request.app.state.voice
    if result is None:
        raise DomainError(
            "voice_unavailable", "Private voice storage is not configured", 503
        )
    return result


Voice = Annotated[VoiceService, Depends(voice_service)]


def public_voice(record: object) -> dict[str, object]:
    from api.domain.voice import VoiceAsset

    assert isinstance(record, VoiceAsset)
    result = asdict(record)
    for private in (
        "file_ref",
        "requester_uid",
        "transcript_sealed",
        "transcript_language",
        "transcript_confidence_bps",
    ):
        result.pop(private)
    return result | {"duration_ms": record.frames * 1000 // 16000}


@router.post("/copilot/voice", status_code=202)
def upload_question(
    payload: Annotated[bytes, Body(media_type="audio/wav")],
    content_type: Annotated[str, Header(alias="Content-Type")],
    who: Who,
    key: Key,
    voice: Voice,
    jobs: Annotated[JobService, Depends(job_service)],
) -> dict[str, str]:
    record = voice.upload_question(who, key, payload, content_type)
    job = voice.queue_question(
        who,
        sha256(("queue:" + key + ":" + record.id).encode()).hexdigest(),
        record.id,
        jobs,
    )
    return {"voice_id": record.id, "run_id": job.id}


@router.get("/copilot/voice/{vid}")
def question_transcript(vid: str, who: Who, voice: Voice) -> dict[str, object]:
    return voice.question(who, vid)


@router.post("/conversations/{cid}/voice", status_code=201)
def upload_voice(
    cid: str,
    payload: Annotated[bytes, Body(media_type="audio/wav")],
    content_type: Annotated[str, Header(alias="Content-Type")],
    who: Who,
    key: Key,
    voice: Voice,
) -> dict[str, object]:
    record = voice.upload(who, key, cid, payload, content_type)
    return public_voice(record)


@router.get("/voice/{vid}")
def get_voice(vid: str, who: Who, voice: Voice) -> dict[str, object]:
    record = voice.get(who, vid)
    return public_voice(record)


@router.get("/voice/{vid}/content", response_class=Response)
def get_voice_content(vid: str, who: Who, voice: Voice) -> Response:
    return Response(
        voice.content(who, vid),
        media_type="audio/wav",
        headers={"Content-Disposition": 'inline; filename="voice.wav"'},
    )
