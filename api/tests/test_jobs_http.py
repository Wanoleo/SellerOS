from datetime import UTC, datetime

from fastapi.testclient import TestClient

from api.app import create_app
from api.domain.models import Actor, DomainError, PaymentMode, Role
from api.domain.payments import ClaimInput
from api.repo.memory import MemoryRepository
from api.services.jobs import JobService
from api.services.payments import PaymentService
from api.settings import Settings

HEADERS = {
    "Authorization": "Bearer synthetic-token",
    "Idempotency-Key": "synthetic-key",
}


class Verifier:
    def verify(self, token: str) -> str:
        if token != "synthetic-token":
            raise DomainError("unauthorized", "Invalid token", 401)
        return "owner"


def client_for_jobs(*, configured: bool = True) -> tuple[TestClient, str]:
    repo = MemoryRepository()
    repo.seed_member("seller-a", "owner", Role.OWNER)
    owner = Actor("owner", "seller-a", Role.OWNER)
    payments = PaymentService(
        repo, reference_key=b"synthetic-reference-key-for-tests-only"
    )
    product = payments.create_product(owner, "p", "Box", 500000, 470000, 1)
    order = payments.confirm_order(
        owner, "o", "customer", [(product.id, 1)], PaymentMode.PREPAID
    )
    claim = payments.record_claim(
        owner,
        "c",
        order.id,
        order.version,
        ClaimInput("TXN-A1", 500000, datetime.now(UTC), "receipt", "a" * 64),
    )
    app = create_app(
        Settings(app_env="test"),
        commerce=payments,
        jobs=JobService(repo) if configured else None,
        token_verifier=Verifier(),
    )
    return TestClient(app), claim.id


def test_reinvestigate_api_auth_replay_and_version() -> None:
    client, cid = client_for_jobs()
    url = f"/sellers/seller-a/claims/{cid}/reinvestigate"
    response = client.post(url, json={"expected_version": 1}, headers=HEADERS)
    assert response.status_code == 202 and set(response.json()) == {"run_id"}
    assert (
        client.post(url, json={"expected_version": 1}, headers=HEADERS).json()
        == response.json()
    )
    assert (
        client.post(url, json={"expected_version": 99}, headers=HEADERS).status_code
        == 409
    )
    assert client.post(url, json={"expected_version": 1}).status_code == 401
    assert (
        client.post(
            url, json={"expected_version": 1, "status": "VERIFIED"}, headers=HEADERS
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/sellers/seller-b/claims/{cid}/reinvestigate",
            json={"expected_version": 1},
            headers=HEADERS,
        ).status_code
        == 404
    )


def test_reinvestigation_api_queue_capacity_returns_retry_hint() -> None:
    client, cid = client_for_jobs()
    url = f"/sellers/seller-a/claims/{cid}/reinvestigate"
    for i in range(10):
        assert (
            client.post(
                url,
                json={"expected_version": 1},
                headers=HEADERS | {"Idempotency-Key": f"e-{i}"},
            ).status_code
            == 202
        )
    full = client.post(
        url,
        json={"expected_version": 1},
        headers=HEADERS | {"Idempotency-Key": "overflow"},
    )
    assert full.status_code == 429 and full.headers["retry-after"] == "60"


def test_unconfigured_reinvestigation_route_fails_closed() -> None:
    client, cid = client_for_jobs(configured=False)
    assert (
        client.post(
            f"/sellers/seller-a/claims/{cid}/reinvestigate",
            json={"expected_version": 1},
            headers=HEADERS,
        ).status_code
        == 503
    )
