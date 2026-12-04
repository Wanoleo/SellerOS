import os
from urllib.parse import quote
from uuid import uuid4

import httpx
import pytest

from api.domain.models import Actor, DomainError, Role
from api.repo.base import Repository
from api.repo.local import emulator_repository
from api.repo.memory import MemoryRepository
from api.security.evidence_emulator import EmulatorEvidenceStorage
from api.security.evidence_storage import (
    EvidenceStorage,
    MemoryEvidenceStorage,
)
from api.services.evidence import EvidenceService
from api.services.jobs import JobService
from api.services.messages import MessageService
from api.services.voice import VoiceService
from api.tests.test_evidence import png
from api.tests.test_voice import wav


@pytest.mark.parametrize("storage", ["memory", "firestore"])
def test_evidence_metadata_private_storage_and_replay_parity(storage: str) -> None:
    sid = "test-" + uuid4().hex
    repo: Repository
    objects: EvidenceStorage
    cloud_storage = None
    database = None
    if storage == "firestore":
        database = emulator_repository("demo-selleros-local")
        database.client.collection("sellers").document(sid).collection(
            "members"
        ).document("owner").set({"role": "owner"})
        repo = database
        cloud_storage = EmulatorEvidenceStorage(
            "demo-selleros-local", os.environ["FIREBASE_STORAGE_EMULATOR_HOST"]
        )
        objects = cloud_storage
    else:
        memory = MemoryRepository()
        memory.seed_member(sid, "owner", Role.OWNER)
        repo, objects = memory, MemoryEvidenceStorage()
    owner = Actor("owner", sid, Role.OWNER)
    try:
        service = EvidenceService(repo, objects)
        ready = service.upload(owner, "upload", png(), "image/png")
        assert ready.status == "ready"
        assert service.get_content(owner, ready.id) == png()
        assert (
            EvidenceService(repo, objects).upload(owner, "upload", png(), "image/png")
            == ready
        )
        assert sorted(event.action for event in service.list_audit(owner)) == [
            "evidence.accepted",
            "evidence.ready",
        ]
        messages = MessageService(repo, JobService(repo), demo_enabled=True)
        messages.open_simulated_conversation(
            owner, "open-voice", "conversation", "customer"
        )
        voice = VoiceService(repo, objects)
        audio = voice.upload(owner, "voice", "conversation", wav(), "audio/wav")
        assert voice.content(owner, audio.id) == wav()
        assert voice.upload(owner, "voice", "conversation", wav(), "audio/wav") == audio
        voice_job = messages.ingest_voice(
            owner, "voice-message", "conversation", "client", audio.id
        )
        assert voice_job.kind == "transcribe_voice"
        objects.delete_voice(sid, audio.id)
        with pytest.raises(DomainError):
            voice.content(owner, audio.id)
        with pytest.raises(DomainError) as tenant:
            service.get_content(Actor("owner", "other-" + sid, Role.OWNER), ready.id)
        assert tenant.value.status == 404
        if cloud_storage is not None:
            endpoint = os.environ["FIREBASE_STORAGE_EMULATOR_HOST"]
            path = quote(ready.file_ref, safe="")
            direct = httpx.get(
                f"http://{endpoint}/v0/b/demo-selleros-local.appspot.com/o/{path}",
                timeout=10,
                trust_env=False,
            )
            assert direct.status_code == 403
    finally:
        if cloud_storage is not None:
            cloud_storage.close()
        if database is not None:
            database.client.close()
