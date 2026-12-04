import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from api.domain.models import DomainError
from api.settings import Settings
from api.tests.test_reservation_expiry import setup


class Verifier:
    def verify(self, token: str) -> str:
        if token not in {"owner", "staff"}:
            raise DomainError("unauthorized", "Invalid authentication token", 401)
        return token


def test_settings_http_get_update_replay_and_disable() -> None:
    service, _, _, _, _ = setup()
    client = TestClient(
        create_app(
            Settings(app_env="test"), commerce=service, token_verifier=Verifier()
        )
    )
    headers = {"Authorization": "Bearer owner", "Idempotency-Key": "ttl"}
    assert client.get("/sellers/seller/settings", headers=headers).json() == {
        "reservation_ttl_seconds": None,
        "version": 1,
    }
    payload = {"expected_version": 1, "reservation_ttl_seconds": 60}
    first = client.post("/sellers/seller/settings", json=payload, headers=headers)
    assert first.status_code == 200
    assert first.json() == {"reservation_ttl_seconds": 60, "version": 2}
    assert (
        client.post("/sellers/seller/settings", json=payload, headers=headers).json()
        == first.json()
    )
    disabled = client.post(
        "/sellers/seller/settings",
        json={"expected_version": 2, "reservation_ttl_seconds": None},
        headers=headers | {"Idempotency-Key": "disable"},
    )
    assert (
        disabled.status_code == 200
        and disabled.json()["reservation_ttl_seconds"] is None
    )


@pytest.mark.parametrize(
    "case,status",
    [
        ("staff", 403),
        ("tenant", 404),
        ("boolean", 422),
        ("missing", 422),
        ("unknown", 422),
    ],
)
def test_settings_http_rejects_unsafe_changes(case: str, status: int) -> None:
    service, _, owner, _, _ = setup()
    client = TestClient(
        create_app(
            Settings(app_env="test"), commerce=service, token_verifier=Verifier()
        )
    )
    headers = {"Authorization": "Bearer owner", "Idempotency-Key": "ttl"}
    payload: dict[str, object] = {"expected_version": 1, "reservation_ttl_seconds": 60}
    sid = "seller"
    if case == "staff":
        headers["Authorization"] = "Bearer staff"
    elif case == "tenant":
        sid = "other"
    elif case == "boolean":
        payload["reservation_ttl_seconds"] = True
    elif case == "missing":
        payload.pop("reservation_ttl_seconds")
    else:
        payload["seller_id"] = "other"
    result = client.post(f"/sellers/{sid}/settings", json=payload, headers=headers)
    assert result.status_code == status
    assert result.json()["request_id"] == result.headers["x-request-id"]
    assert service.get_reservation_settings(owner).version == 1
