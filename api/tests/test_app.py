import logging

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from api.app import create_app
from api.settings import Settings


def test_health_and_private_logging(caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.INFO, logger="selleros.requests"):
        response = TestClient(create_app(Settings())).get(
            "/health?private=customer-secret"
        )
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert response.headers["x-request-id"] in caplog.text
    assert "customer-secret" not in caplog.text
    assert response.headers["x-content-type-options"] == "nosniff"


def test_errors_have_safe_contract() -> None:
    response = TestClient(create_app(Settings())).get("/missing")
    assert response.status_code == 404
    assert set(response.json()) == {"code", "message", "request_id", "details"}
    assert response.json()["request_id"] == response.headers["x-request-id"]


def test_unhandled_error_does_not_disclose_details() -> None:
    app = create_app(Settings())

    @app.get("/failure")
    def fail() -> None:
        raise RuntimeError("private-bank-record")

    response = TestClient(app).get("/failure")
    assert response.status_code == 500
    assert "private-bank-record" not in response.text


@pytest.mark.parametrize(
    "override",
    [
        {"llm_mode": "fake"},
        {"demo_enabled": True},
        {"firestore_emulator_host": "localhost:8080"},
        {"firebase_auth_emulator_host": "localhost:9099"},
        {"firebase_project_id": "demo-selleros"},
    ],
)
def test_production_rejects_demo_configuration(override: dict[str, object]) -> None:
    config = {
        "app_env": "production",
        "llm_mode": "live",
        "firebase_project_id": "selleros",
    }
    with pytest.raises(ValidationError):
        Settings.model_validate(config | override)


def test_cors_rejects_unlisted_origin() -> None:
    response = TestClient(create_app(Settings())).options(
        "/health",
        headers={
            "Origin": "https://untrusted.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert "access-control-allow-origin" not in response.headers
