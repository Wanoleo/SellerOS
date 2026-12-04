import os
from unittest.mock import patch
from uuid import uuid4

import pytest
from cryptography.fernet import Fernet

from api.demo import synthetic_receipt
from api.domain.models import DomainError
from api.integration.test_payment_ledger_integration import KEY, environment
from api.repo.firestore import FirestoreRepository
from api.repo.memory import MemoryRepository
from api.repo.privacy_store import (
    ErasureStore,
    FirestoreErasureStore,
    MemoryErasureStore,
)
from api.security.customer_vault import CustomerVault
from api.security.evidence_emulator import EmulatorEvidenceStorage
from api.security.evidence_storage import EvidenceStorage, MemoryEvidenceStorage
from api.services.evidence import EvidenceService
from api.services.jobs import JobService
from api.services.messages import MessageService
from api.services.privacy import PrivacyService
from api.services.voice import VoiceService
from api.tests.test_jobs import Clock
from api.tests.test_voice import wav


@pytest.mark.parametrize("storage", ["memory", "firestore"])
@pytest.mark.parametrize("kind", ["image", "voice"])
def test_private_object_keys_are_idempotent_and_reject_different_bytes(
    storage: str, kind: str
) -> None:
    sid = "test-" + uuid4().hex
    asset = ("voice-" if kind == "voice" else "") + uuid4().hex
    objects: EvidenceStorage = (
        MemoryEvidenceStorage()
        if storage == "memory"
        else EmulatorEvidenceStorage(
            "demo-selleros-local", os.environ["FIREBASE_STORAGE_EMULATOR_HOST"]
        )
    )
    put = objects.put_voice if kind == "voice" else objects.put
    read = objects.read_voice if kind == "voice" else objects.read
    data = b"synthetic-private-A"
    try:
        put(sid, asset, data)
        put(sid, asset, data)
        with pytest.raises(DomainError):
            put(sid, asset, b"synthetic-private-B")
        assert read(sid, asset, len(data)) == data
        assert objects.erase_tenant_batch(sid)
    finally:
        if isinstance(objects, EmulatorEvidenceStorage):
            objects.close()


@pytest.mark.parametrize("storage", ["memory", "firestore"])
@pytest.mark.parametrize("kind", ["image", "voice"])
def test_retired_private_bytes_cannot_be_recreated_by_a_late_upload(
    storage: str, kind: str
) -> None:
    _, repo, owner, _ = environment(storage)
    clock = Clock()
    objects: EvidenceStorage
    eraser: ErasureStore
    if isinstance(repo, MemoryRepository):
        objects = MemoryEvidenceStorage()
        eraser = MemoryErasureStore(repo)
    else:
        assert isinstance(repo, FirestoreRepository)
        objects = EmulatorEvidenceStorage(
            "demo-selleros-local", os.environ["FIREBASE_STORAGE_EMULATOR_HOST"]
        )
        eraser = FirestoreErasureStore(repo)
    images = EvidenceService(repo, objects, clock=clock)
    voice = VoiceService(repo, objects, clock)
    privacy = PrivacyService(
        repo, objects, eraser, KEY, CustomerVault(Fernet.generate_key()), enabled=True
    )
    privacy.clock = clock
    messages = MessageService(
        repo, JobService(repo, clock=clock), clock=clock, demo_enabled=True
    )
    messages.open_simulated_conversation(owner, "open", "conversation", "customer")
    method = "put" if kind == "image" else "put_voice"

    def upload() -> object:
        if kind == "image":
            return images.upload(
                owner, "upload", synthetic_receipt("private"), "image/png"
            )
        return voice.upload(owner, "upload", "conversation", wav(), "audio/wav")

    try:
        with (
            patch.object(
                objects,
                method,
                side_effect=DomainError(
                    "storage_unavailable", "Synthetic failure", 503
                ),
            ),
            pytest.raises(DomainError),
        ):
            upload()
        clock.advance(31 * 86400)
        original = getattr(objects, method)
        retired: list[str] = []

        def late_write(sid: str, asset_id: str, payload: bytes) -> None:
            plan = privacy.purge_expired(owner, "retention", 1)
            assert plan.status == "complete"
            retired.append(asset_id)
            original(sid, asset_id, payload)

        with (
            patch.object(objects, method, side_effect=late_write),
            pytest.raises(DomainError),
        ):
            upload()
        assert len(retired) == 1
        asset_id = retired[0]
        if isinstance(objects, MemoryEvidenceStorage):
            assert objects.objects[owner.seller_id, asset_id] == b""
        else:
            assert isinstance(objects, EmulatorEvidenceStorage)
            suffix = (
                f"voice/{asset_id}/normalized.wav"
                if kind == "voice"
                else f"evidence/{asset_id}/display.png"
            )
            blob = objects.bucket.blob(f"sellers/{owner.seller_id}/{suffix}")
            blob.reload(timeout=5, retry=None)
            assert blob.size == 0
        if kind == "image":
            assert (
                repo.run(owner.seller_id, lambda uow: uow.get_evidence(asset_id))
                is None
            )
        else:
            assert (
                repo.run(owner.seller_id, lambda uow: uow.get_voice(asset_id)) is None
            )
        assert objects.erase_tenant_batch(owner.seller_id)
    finally:
        if isinstance(objects, EmulatorEvidenceStorage):
            objects.close()
        if isinstance(repo, FirestoreRepository):
            repo.client.close()
