from fastapi.testclient import TestClient

from api.app import create_app
from api.domain.models import Role
from api.repo.memory import MemoryRepository
from api.security.limits import ApiLimits
from api.services.commerce import CommerceService
from api.settings import Settings


class Verifier:
    def verify(self, token: str) -> str:
        return "owner"


def test_authenticated_quota_preserves_error_contract_and_cors() -> None:
    repo = MemoryRepository()
    repo.seed_member("seller", "owner", Role.OWNER)
    app = create_app(
        Settings(app_env="test"),
        commerce=CommerceService(repo),
        token_verifier=Verifier(),
    )
    app.state.api_limits = ApiLimits(repo, user_reads=1)
    headers = {
        "Authorization": "Bearer synthetic-token",
        "Origin": "http://localhost:5173",
    }
    client = TestClient(app)
    assert client.get("/sellers/seller/products", headers=headers).status_code == 200
    response = client.get("/sellers/seller/products", headers=headers)
    assert response.status_code == 429
    assert response.headers["Retry-After"] == "60"
    assert response.headers["access-control-allow-origin"] == headers["Origin"]
    assert response.json()["request_id"] == response.headers["x-request-id"]
    assert set(response.json()) == {"code", "message", "request_id", "details"}


def test_oversized_request_rejected_before_auth_with_cors_and_request_id() -> None:
    client = TestClient(create_app(Settings(app_env="test")))
    response = client.post(
        "/sellers/seller/products",
        content=b"x" * 1_048_577,
        headers={"Origin": "http://localhost:5173"},
    )
    assert response.status_code == 413
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.json()["request_id"] == response.headers["x-request-id"]


def test_write_replay_is_charged_but_never_creates_extra_product() -> None:
    repo = MemoryRepository()
    repo.seed_member("seller", "owner", Role.OWNER)
    service = CommerceService(repo)
    app = create_app(
        Settings(app_env="test"), commerce=service, token_verifier=Verifier()
    )
    app.state.api_limits = ApiLimits(repo, user_writes=1)
    client = TestClient(app)
    headers = {"Authorization": "Bearer synthetic-token", "Idempotency-Key": "one"}
    payload = {
        "name": "Synthetic box",
        "price_paisa": 100,
        "floor_price_paisa": 90,
        "stock": 2,
    }
    assert (
        client.post(
            "/sellers/seller/products", json=payload, headers=headers
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/sellers/seller/products", json=payload, headers=headers
        ).status_code
        == 429
    )
    assert (
        len(client.get("/sellers/seller/products", headers=headers).json()["items"])
        == 1
    )
