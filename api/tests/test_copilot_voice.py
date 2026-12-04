import pytest
from cryptography.fernet import Fernet

from api.domain.jobs import JobKind, JobStatus
from api.domain.models import Actor, DomainError, Role
from api.security.sealed_text import SealedTextVault
from api.services.voice import VoiceService
from api.tests.test_messages import setup
from api.tests.test_voice import wav
from api.voice_contracts import TranscribeVoiceHandler, Transcript


@pytest.mark.parametrize("confidence", [8000, 9800])
def test_seller_voice_is_encrypted_reviewable_and_never_enters_sales(
    confidence: int,
) -> None:
    from api.security.evidence_storage import MemoryEvidenceStorage

    messages, jobs, repo, actor = setup()
    voice = VoiceService(
        repo,
        MemoryEvidenceStorage(),
        messages.clock,
        question_vault=SealedTextVault(Fernet(Fernet.generate_key())),
    )
    asset = voice.upload_question(actor, "clip", wav(), "audio/wav")
    job = voice.queue_question(actor, "queue", asset.id, jobs)

    class Transcriber:
        def transcribe(self, data: bytes) -> Transcript:
            assert data == wav()
            return Transcript(
                text="Aaj kitna munafa hua?",
                language="roman_ur",
                confidence_bps=confidence,
            )

    jobs.handlers[JobKind.TRANSCRIBE_VOICE] = TranscribeVoiceHandler(
        voice, messages, Transcriber()
    )
    result = jobs.run_once(actor, job.id, "worker")
    assert result is not None and result.status == (
        JobStatus.SUCCEEDED if confidence >= 9000 else JobStatus.WAITING_HUMAN
    )
    transcript = voice.question(actor, asset.id)
    assert transcript["text"] == "Aaj kitna munafa hua?"
    assert transcript["confidence_bps"] == confidence
    with repo.transaction(actor.seller_id) as data:
        assert not data.orders and not data.allocations and not data.messages
        assert len(data.outbox) == 1
        stored = data.voice_assets[asset.id]
        assert "munafa" not in str(stored)
        assert stored.transcript_sealed is not None
        assert stored.transcript_sealed not in str(data.idempotency)
    with pytest.raises(DomainError):
        voice.question(Actor("staff", actor.seller_id, Role.STAFF), asset.id)
    with pytest.raises(DomainError):
        voice.question(Actor("owner", "other", Role.OWNER), asset.id)


def test_sealed_text_is_bound_to_tenant_record_and_purpose() -> None:
    vault = SealedTextVault(Fernet(Fernet.generate_key()))
    sealed = vault.seal("seller", "voice-id", "copilot", "Synthetic private question")
    assert (
        vault.open("seller", "voice-id", "copilot", sealed)
        == "Synthetic private question"
    )
    for sid, rid, purpose in [
        ("other", "voice-id", "copilot"),
        ("seller", "other", "copilot"),
        ("seller", "voice-id", "receipt"),
    ]:
        with pytest.raises(DomainError):
            vault.open(sid, rid, purpose, sealed)


def test_voice_question_keeps_report_dates_while_redacting_financial_identifiers() -> (
    None
):
    from api.security.evidence_storage import MemoryEvidenceStorage

    messages, jobs, repo, actor = setup()
    voice = VoiceService(
        repo,
        MemoryEvidenceStorage(),
        messages.clock,
        question_vault=SealedTextVault(Fernet(Fernet.generate_key())),
    )
    asset = voice.upload_question(actor, "clip", wav(), "audio/wav")
    job = voice.queue_question(actor, "queue", asset.id, jobs)

    class Transcriber:
        def transcribe(self, data: bytes) -> Transcript:
            return Transcript(
                text="Income from 2026-12-01 to 2026-12-04 into PK36SCBL0000001123456702",
                language="en",
                confidence_bps=9800,
            )

    jobs.handlers[JobKind.TRANSCRIBE_VOICE] = TranscribeVoiceHandler(
        voice, messages, Transcriber()
    )
    result = jobs.run_once(actor, job.id, "worker")
    assert result is not None and result.status == JobStatus.SUCCEEDED
    question = voice.question(actor, asset.id)
    assert "2026-12-01" in str(question["text"]) and "2026-12-04" in str(
        question["text"]
    )
    assert "SCBL" not in str(question["text"]) and question["requires_review"] is True
    with repo.transaction(actor.seller_id) as data:
        assert not data.orders and not data.allocations and not data.messages
