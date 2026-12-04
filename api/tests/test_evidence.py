from dataclasses import replace
from io import BytesIO

import pytest
from PIL import Image

from api.domain.models import Actor, DomainError, Role
from api.repo.memory import MemoryRepository
from api.security.evidence_storage import MemoryEvidenceStorage
from api.services.evidence import EvidenceService
from api.services.image_validation import prepare_image


def png() -> bytes:
    output = BytesIO()
    Image.new("RGB", (12, 8), "white").save(output, format="PNG")
    return output.getvalue()


def setup() -> tuple[EvidenceService, MemoryRepository, MemoryEvidenceStorage, Actor]:
    repo, storage = MemoryRepository(), MemoryEvidenceStorage()
    repo.seed_member("seller", "owner", Role.OWNER)
    return (
        EvidenceService(repo, storage),
        repo,
        storage,
        Actor("owner", "seller", Role.OWNER),
    )


def test_images_are_decoded_reencoded_and_metadata_stripped() -> None:
    output = BytesIO()
    image = Image.new("RGB", (12, 8), "white")
    exif = Image.Exif()
    exif[315], exif[274] = "synthetic-private-author", 6
    image.save(output, format="JPEG", exif=exif)
    prepared = prepare_image(output.getvalue(), "image/jpeg")
    assert prepared.had_exif and (prepared.width, prepared.height) == (8, 12)
    with Image.open(BytesIO(prepared.display)) as sanitized:
        assert sanitized.format == "PNG" and not sanitized.getexif()
        assert "icc_profile" not in sanitized.info
    assert b"synthetic-private-author" not in prepared.display
    assert len(prepared.sha256) == 64 and len(prepared.dhash) == 16


@pytest.mark.parametrize(
    "data,mime",
    [
        (b"<svg></svg>", "image/svg+xml"),
        (png(), "image/jpeg"),
        (b"MZexecutable", "image/png"),
        (png()[:24], "image/png"),
        (b"", "image/png"),
    ],
)
def test_invalid_uploads_are_rejected(data: bytes, mime: str) -> None:
    with pytest.raises(DomainError) as error:
        prepare_image(data, mime)
    assert error.value.status == 422


def test_encoded_and_decoded_size_caps_are_enforced() -> None:
    with pytest.raises(DomainError) as encoded:
        prepare_image(b"x" * 1_048_577, "image/png")
    assert encoded.value.status == 413
    output = BytesIO()
    Image.new("RGB", (2100, 2000), "white").save(output, format="PNG")
    with pytest.raises(DomainError) as decoded:
        prepare_image(output.getvalue(), "image/png")
    assert decoded.value.status == 413


def test_upload_replay_and_private_reads_never_verify_payment() -> None:
    service, repo, storage, owner = setup()
    ready = service.upload(owner, "upload", png(), "image/png")
    assert ready.status == "ready" and ready.version == 2
    assert service.upload(owner, "upload", png(), "image/png") == ready
    assert service.get_evidence(owner, ready.id) == ready
    assert service.get_content(owner, ready.id) == png()
    assert len(storage.objects) == 1
    with repo.transaction("seller") as data:
        assert len(data.evidence) == 1 and not data.orders and not data.allocations
        assert [event.action for event in data.audit] == [
            "evidence.accepted",
            "evidence.ready",
        ]
    with pytest.raises(DomainError) as denied:
        service.get_content(Actor("owner", "other", Role.OWNER), ready.id)
    assert denied.value.status == 404


def test_storage_failure_is_pending_and_retry_recovers_same_record() -> None:
    service, repo, storage, owner = setup()
    storage.fail_writes = True
    with pytest.raises(DomainError) as failed:
        service.upload(owner, "upload", png(), "image/png")
    assert failed.value.status == 503
    with repo.transaction("seller") as data:
        pending = next(iter(data.evidence.values()))
        assert pending.status == "pending" and pending.version == 1
    with pytest.raises(DomainError):
        service.get_content(owner, pending.id)
    storage.fail_writes = False
    ready = service.upload(owner, "upload", png(), "image/png")
    assert ready.id == pending.id and ready.status == "ready"
    with repo.transaction("seller") as data:
        assert len(data.evidence) == 1 and len(data.audit) == 2


def test_content_integrity_and_idempotency_conflicts_fail_closed() -> None:
    service, repo, storage, owner = setup()
    ready = service.upload(owner, "upload", png(), "image/png")
    modified = BytesIO()
    Image.new("RGB", (12, 8), "black").save(modified, format="PNG")
    with pytest.raises(DomainError) as conflict:
        service.upload(owner, "upload", modified.getvalue(), "image/png")
    assert conflict.value.status == 409
    storage.objects["seller", ready.id] = b"corrupt"
    with pytest.raises(DomainError) as invalid:
        service.get_content(owner, ready.id)
    assert invalid.value.status == 503
    with pytest.raises(DomainError):
        repo.run(
            "seller",
            lambda uow: uow.put_evidence(replace(ready, sha256="0" * 64, version=3)),
        )
