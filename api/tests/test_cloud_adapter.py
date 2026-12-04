from datetime import timedelta
from unittest.mock import MagicMock, patch

import pytest

from api.domain.models import DomainError
from api.security.evidence_cloud import EMULATOR_VARIABLES, CloudEvidenceStorage


@pytest.mark.parametrize("voice", [False, True])
def test_cloud_retention_overwrites_private_bytes_with_a_content_free_barrier(
    monkeypatch: pytest.MonkeyPatch, voice: bool
) -> None:
    clean_environment(monkeypatch)
    client = MagicMock()
    client._connection.API_BASE_URL = "https://storage.googleapis.com"
    with patch("api.security.evidence_cloud.storage.Client", return_value=client):
        store = CloudEvidenceStorage(
            "synthetic-project", "synthetic-private-bucket", object()
        )
        if voice:
            store.retire_voice("seller", "voice-note")
            expected = "sellers/seller/voice/voice-note/normalized.wav"
        else:
            store.retire("seller", "receipt")
            expected = "sellers/seller/evidence/receipt/display.png"
    client.bucket.return_value.blob.assert_called_once_with(expected)
    blob = client.bucket.return_value.blob.return_value
    blob.upload_from_string.assert_called_once_with(
        b"", content_type="application/octet-stream", timeout=5, retry=None
    )
    blob.delete.assert_not_called()


def clean_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in EMULATOR_VARIABLES:
        monkeypatch.delenv(name, raising=False)


def test_cloud_signing_is_scoped_and_short_lived(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    clean_environment(monkeypatch)
    client, credentials = MagicMock(), MagicMock()
    client._connection.API_BASE_URL = "https://storage.googleapis.com"
    blob = client.bucket.return_value.blob.return_value
    blob.generate_signed_url.return_value = (
        "https://storage.googleapis.com/synthetic-private-bucket/receipt?synthetic=1"
    )
    with patch("api.security.evidence_cloud.storage.Client", return_value=client):
        store = CloudEvidenceStorage(
            "synthetic-project",
            "synthetic-private-bucket",
            credentials,
            "synthetic-signer@synthetic-project.iam.gserviceaccount.com",
        )
        url = store.signed_url("seller", "receipt")
    assert url.startswith("https://storage.googleapis.com/")
    client.bucket.return_value.blob.assert_called_once_with(
        "sellers/seller/evidence/receipt/display.png"
    )
    assert blob.generate_signed_url.call_args.kwargs["expiration"] == timedelta(
        minutes=5
    )
    assert blob.generate_signed_url.call_args.kwargs["method"] == "GET"
    credentials.refresh.assert_called_once()


def test_cloud_adapter_has_no_emulator_or_unsigned_fallback(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    clean_environment(monkeypatch)
    monkeypatch.setenv("STORAGE_EMULATOR_HOST", "http://127.0.0.1:9299")
    with (
        patch("api.security.evidence_cloud.storage.Client") as constructor,
        pytest.raises(DomainError),
    ):
        CloudEvidenceStorage("synthetic-project", "synthetic-private-bucket", object())
    constructor.assert_not_called()
    clean_environment(monkeypatch)
    client = MagicMock()
    client._connection.API_BASE_URL = "https://storage.googleapis.com"
    with patch("api.security.evidence_cloud.storage.Client", return_value=client):
        store = CloudEvidenceStorage(
            "synthetic-project", "synthetic-private-bucket", object()
        )
        with pytest.raises(DomainError) as unavailable:
            store.signed_url("seller", "receipt")
    assert unavailable.value.code == "signing_unavailable"
