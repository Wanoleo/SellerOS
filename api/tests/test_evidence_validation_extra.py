from io import BytesIO

import pytest
from PIL import Image

from api.domain.models import DomainError
from api.security.evidence_emulator import EmulatorEvidenceStorage
from api.security.evidence_storage import MemoryEvidenceStorage
from api.services.image_validation import prepare_image
from api.tests.test_evidence import png, setup


@pytest.mark.parametrize(
    "image_format,mime",
    [("PNG", "image/png"), ("JPEG", "image/jpeg"), ("WEBP", "image/webp")],
)
def test_supported_image_formats_normalize_to_png(image_format: str, mime: str) -> None:
    output = BytesIO()
    Image.new("RGB", (12, 8), "white").save(output, format=image_format)
    image = prepare_image(output.getvalue(), mime)
    with Image.open(BytesIO(image.display)) as display:
        assert (
            display.format == "PNG"
            and display.mode == "RGB"
            and display.size == (12, 8)
        )


def test_animated_receipt_is_rejected() -> None:
    output = BytesIO()
    Image.new("RGB", (12, 8), "white").save(
        output,
        format="PNG",
        save_all=True,
        append_images=[Image.new("RGB", (12, 8), "black")],
        duration=100,
        loop=0,
    )
    with pytest.raises(DomainError) as error:
        prepare_image(output.getvalue(), "image/png")
    assert error.value.status == 422


def test_ambiguous_object_write_recovers_without_duplicate_record() -> None:
    class AmbiguousStorage(MemoryEvidenceStorage):
        ambiguous = True

        def put(self, seller_id: str, eid: str, data: bytes) -> None:
            super().put(seller_id, eid, data)
            if self.ambiguous:
                raise DomainError("storage_unavailable", "Unknown write outcome", 503)

    service, repo, _, owner = setup()
    storage = AmbiguousStorage()
    service.storage = storage
    with pytest.raises(DomainError):
        service.upload(owner, "upload", png(), "image/png")
    assert len(storage.objects) == 1
    storage.ambiguous = False
    ready = service.upload(owner, "upload", png(), "image/png")
    assert ready.status == "ready" and len(storage.objects) == 1
    with repo.transaction("seller") as data:
        assert len(data.evidence) == 1 and len(data.audit) == 2


def test_storage_adapter_is_fixed_to_loopback_and_detects_env_change(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("FIREBASE_STORAGE_EMULATOR_HOST", "127.0.0.1:9299")
    adapter = EmulatorEvidenceStorage("demo-selleros-local", "127.0.0.1:9299")
    try:
        assert adapter.client._connection.API_BASE_URL == "http://127.0.0.1:9299"
        assert adapter.bucket.name == "demo-selleros-local.appspot.com"
        monkeypatch.setenv("FIREBASE_STORAGE_EMULATOR_HOST", "external.example:443")
        with pytest.raises(DomainError) as changed:
            adapter.put("seller", "evidence", png())
        assert changed.value.code == "emulator_required"
    finally:
        adapter.close()


def test_emulator_adapter_refuses_non_demo_project(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("FIREBASE_STORAGE_EMULATOR_HOST", "127.0.0.1:9299")
    with pytest.raises(DomainError):
        EmulatorEvidenceStorage("real-project", "127.0.0.1:9299")


def test_download_uses_fresh_scoped_reference_and_bounded_range(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from unittest.mock import MagicMock

    monkeypatch.setenv("FIREBASE_STORAGE_EMULATOR_HOST", "127.0.0.1:9299")
    adapter = EmulatorEvidenceStorage("demo-selleros-local", "127.0.0.1:9299")
    try:
        metadata, download = MagicMock(), MagicMock()
        metadata.size = len(png())
        metadata.media_link = "https://external.invalid/untrusted-metadata"
        download.download_as_bytes.return_value = png()
        adapter.bucket = MagicMock()
        adapter.bucket.blob.side_effect = [metadata, download]
        assert adapter.read("seller", "evidence", len(png())) == png()
        metadata.download_as_bytes.assert_not_called()
        assert download.download_as_bytes.call_args.kwargs["end"] == len(png()) - 1
        assert all(
            call.args == ("sellers/seller/evidence/evidence/display.png",)
            for call in adapter.bucket.blob.call_args_list
        )
    finally:
        adapter.close()


def test_object_io_is_never_inside_repository_transaction() -> None:
    from collections.abc import Callable

    from api.domain.models import Actor, Role
    from api.repo.base import UnitOfWork
    from api.repo.memory import MemoryRepository
    from api.services.evidence import EvidenceService

    class Repo(MemoryRepository):
        depth = 0

        def run[T](self, seller_id: str, work: Callable[[UnitOfWork], T]) -> T:
            self.depth += 1
            try:
                return super().run(seller_id, work)
            finally:
                self.depth -= 1

    repo = Repo()
    repo.seed_member("seller", "owner", Role.OWNER)

    class Store(MemoryEvidenceStorage):
        def put(self, seller_id: str, eid: str, data: bytes) -> None:
            assert repo.depth == 0
            super().put(seller_id, eid, data)

        def read(self, seller_id: str, eid: str, expected_size: int) -> bytes:
            assert repo.depth == 0
            return super().read(seller_id, eid, expected_size)

    service = EvidenceService(repo, Store())
    ready = service.upload(
        Actor("owner", "seller", Role.OWNER), "upload", png(), "image/png"
    )
    assert ready.status == "ready"
