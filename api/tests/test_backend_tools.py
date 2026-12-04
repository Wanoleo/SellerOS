from pathlib import Path
from unittest.mock import patch

import pytest

from api.domain.models import DomainError
from api.production import create_production_app
from api.services.normalization import advisory_name, phone_digest, phone_e164
from scripts.backend_security import check, scan_text


def test_normalization_uses_tenant_hmac_and_unicode_digits() -> None:
    key = b"synthetic-reference-key-for-tests-only"
    assert phone_e164("۰۳۰۰ ۱۲۳۴۵۶۷") == "+923001234567"
    assert phone_digest("one", "03001234567", key) == phone_digest(
        "one", "+92 300 1234567", key
    )
    assert phone_digest("one", "03001234567", key) != phone_digest(
        "two", "03001234567", key
    )
    assert advisory_name("  ALI  Ahmed ") == "ali ahmed"
    with pytest.raises(DomainError):
        phone_e164("call arbitrary customer")


def test_offline_scanner_fails_safe_negative_fixtures_without_printing_values(
    tmp_path: Path,
) -> None:
    candidate = "AIza" + "A" * 35
    assert scan_text(candidate) == ["google_key"]
    directory = tmp_path / "api"
    directory.mkdir()
    (directory / "bad.py").write_text(
        "from google.genai import Client\n", encoding="utf-8"
    )
    assert any("model_sdk_outside_gateway" in finding for finding in check(tmp_path))


def test_production_factory_refuses_before_credential_discovery(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("APP_ENV", "local")
    monkeypatch.delenv("REFERENCE_HMAC_KEY_HEX", raising=False)
    with (
        patch("api.production.google.auth.default") as discover,
        pytest.raises(DomainError),
    ):
        create_production_app()
    discover.assert_not_called()
