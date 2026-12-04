from unittest.mock import MagicMock, patch

import pytest
from pydantic import ValidationError

from api.bootstrap import create_emulator_app
from api.domain.models import DomainError
from api.security.auth import EmulatorTokenVerifier, FirebaseTokenVerifier
from api.security.emulator import is_loopback_client
from api.settings import Settings


@pytest.fixture
def environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("FIREBASE_PROJECT_ID", "demo-selleros-local")
    monkeypatch.setenv("LLM_MODE", "fake")
    monkeypatch.setenv("FIRESTORE_EMULATOR_HOST", "127.0.0.1:8180")
    monkeypatch.setenv("FIREBASE_AUTH_EMULATOR_HOST", "127.0.0.1:9199")
    monkeypatch.setenv("FIREBASE_STORAGE_EMULATOR_HOST", "127.0.0.1:9299")


def test_local_composition_is_explicit_and_has_no_credential_discovery(
    environment: None,
) -> None:
    repo = MagicMock()
    with (
        patch("api.bootstrap.emulator_repository", return_value=repo),
        patch("api.bootstrap.firebase_admin.initialize_app") as initialize,
        patch("api.bootstrap.firebase_admin.delete_app"),
    ):
        app = create_emulator_app(Settings(app_env="test", demo_enabled=True))
        assert app.state.commerce.repo is app.state.jobs.repo
        from api.services.reconciliation import RuleReconciler

        assert isinstance(app.state.commerce.reconciler, RuleReconciler)
        assert app.state.settings.firebase_project_id == "demo-selleros-local"
        assert (
            initialize.call_args.kwargs["options"]["projectId"] == "demo-selleros-local"
        )
        assert type(initialize.call_args.args[0]).__name__ == "EmulatorCredentials"
        app.state.close_resources()
        repo.client.close.assert_called_once()


@pytest.mark.parametrize(
    "overrides",
    [
        {"demo_enabled": False},
        {"app_env": "staging"},
        {"llm_mode": "live"},
        {"firebase_project_id": "real-project"},
    ],
)
def test_factory_rejects_non_demo_configuration(
    environment: None, overrides: dict[str, object]
) -> None:
    config = {"app_env": "test", "demo_enabled": True} | overrides
    with patch("api.bootstrap.firebase_admin.initialize_app") as initialize:
        with pytest.raises((DomainError, ValueError, ValidationError)):
            create_emulator_app(Settings.model_validate(config))
        initialize.assert_not_called()


def test_factory_rejects_missing_or_mismatched_actual_auth_host(
    environment: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = Settings(app_env="test", demo_enabled=True)
    monkeypatch.delenv("FIREBASE_AUTH_EMULATOR_HOST")
    with pytest.raises(DomainError):
        create_emulator_app(settings)
    monkeypatch.setenv("FIREBASE_AUTH_EMULATOR_HOST", "external.example:443")
    with pytest.raises(DomainError):
        create_emulator_app(settings)


def test_production_cannot_hide_actual_emulator_environment(environment: None) -> None:
    with pytest.raises(ValidationError):
        Settings(
            app_env="production",
            llm_mode="live",
            firebase_project_id="real-project",
            firestore_emulator_host=None,
            firebase_auth_emulator_host=None,
            firebase_storage_emulator_host=None,
        )


def test_emulator_verifier_refuses_environment_change(
    environment: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    verifier = EmulatorTokenVerifier(object(), "127.0.0.1:9199")
    monkeypatch.setenv("FIREBASE_AUTH_EMULATOR_HOST", "external.example:443")
    with patch("firebase_admin.auth.verify_id_token") as verify:
        with pytest.raises(DomainError) as caught:
            verifier.verify("synthetic-token")
        assert caught.value.status == 503
        verify.assert_not_called()


@pytest.mark.parametrize("uid", [None, "invalid/user"])
def test_invalid_uid_is_an_auth_error(uid: str | None) -> None:
    with (
        patch("firebase_admin.auth.verify_id_token", return_value={"uid": uid}),
        pytest.raises(DomainError) as invalid,
    ):
        FirebaseTokenVerifier(object()).verify("synthetic-token")
    assert invalid.value.status == 401


def test_failed_sdk_initialization_closes_database_client(environment: None) -> None:
    repo = MagicMock()
    with (
        patch("api.bootstrap.emulator_repository", return_value=repo),
        patch(
            "api.bootstrap.firebase_admin.initialize_app",
            side_effect=RuntimeError("synthetic failure"),
        ),
    ):
        with pytest.raises(RuntimeError):
            create_emulator_app(Settings(app_env="test", demo_enabled=True))
        repo.client.close.assert_called_once()


@pytest.mark.parametrize(
    ("host", "expected"),
    [
        ("127.0.0.1", True),
        ("::1", True),
        ("::ffff:127.0.0.1", True),
        ("192.168.1.20", False),
        ("203.0.113.10", False),
        (None, False),
        ("testclient", False),
    ],
)
def test_local_api_network_guard(host: str | None, expected: bool) -> None:
    assert is_loopback_client(host) is expected
