import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from api.domain.models import Actor, DomainError, PaymentMode, Role
from api.repo.memory import MemoryRepository
from api.services.commerce import CommerceService
from api.settings import Settings


class TestVerifier:
    __test__ = False

    def verify(self, token: str) -> str:
        if token != "synthetic-token":
            raise DomainError("unauthorized", "Invalid authentication token", 401)
        return "owner"


@pytest.fixture
def backend() -> tuple[TestClient, CommerceService]:
    repo = MemoryRepository()
    repo.seed_member("seller-a", "owner", Role.OWNER)
    service = CommerceService(repo)
    return TestClient(
        create_app(
            Settings(app_env="test"), commerce=service, token_verifier=TestVerifier()
        )
    ), service


HEADERS = {
    "Authorization": "Bearer synthetic-token",
    "Idempotency-Key": "synthetic-key",
}
PRODUCT = {
    "name": "Box",
    "price_paisa": 500000,
    "floor_price_paisa": 470000,
    "stock": 2,
}


def test_auth_required_and_invalid_token(
    backend: tuple[TestClient, CommerceService],
) -> None:
    client, _ = backend
    for headers in (
        {},
        {"Authorization": "Bearer invalid"},
        {"Authorization": "Basic abc"},
    ):
        response = client.get("/sellers/seller-a/products", headers=headers)
        assert response.status_code == 401
        assert response.headers["www-authenticate"] == "Bearer"


def test_membership_before_object_lookup(
    backend: tuple[TestClient, CommerceService],
) -> None:
    client, _ = backend
    response = client.get("/sellers/seller-b/orders/missing", headers=HEADERS)
    assert response.status_code == 404


def test_create_and_replay_and_conflict(
    backend: tuple[TestClient, CommerceService],
) -> None:
    client, _ = backend
    first = client.post("/sellers/seller-a/products", json=PRODUCT, headers=HEADERS)
    assert first.status_code == 201
    assert (
        client.post("/sellers/seller-a/products", json=PRODUCT, headers=HEADERS).json()
        == first.json()
    )
    assert (
        client.post(
            "/sellers/seller-a/products", json=PRODUCT | {"stock": 3}, headers=HEADERS
        ).status_code
        == 409
    )
    assert (
        len(client.get("/sellers/seller-a/products", headers=HEADERS).json()["items"])
        == 1
    )


@pytest.mark.parametrize(
    "payload",
    [
        PRODUCT | {"price_paisa": 1.5},
        PRODUCT | {"stock": True},
        PRODUCT | {"status": "VERIFIED"},
        PRODUCT | {"seller_id": "seller-b"},
        PRODUCT | {"floor_price_paisa": 999999},
        PRODUCT | {"name": " "},
    ],
)
def test_invalid_writes(
    payload: dict[str, object], backend: tuple[TestClient, CommerceService]
) -> None:
    client, _ = backend
    assert (
        client.post(
            "/sellers/seller-a/products", json=payload, headers=HEADERS
        ).status_code
        == 422
    )


def test_idempotency_header_required(
    backend: tuple[TestClient, CommerceService],
) -> None:
    client, _ = backend
    assert (
        client.post(
            "/sellers/seller-a/products",
            json=PRODUCT,
            headers={"Authorization": HEADERS["Authorization"]},
        ).status_code
        == 422
    )


def test_pagination_limits(backend: tuple[TestClient, CommerceService]) -> None:
    client, _ = backend
    for limit in (0, 101, -1):
        assert (
            client.get(
                f"/sellers/seller-a/products?limit={limit}", headers=HEADERS
            ).status_code
            == 422
        )


def test_direct_approval_cannot_bypass_payment(
    backend: tuple[TestClient, CommerceService],
) -> None:
    client, service = backend
    owner = Actor("owner", "seller-a", Role.OWNER)
    product = service.create_product(owner, "p", "Box", 500000, 470000, 2)
    order = service.confirm_order(
        owner, "o", "customer", [(product.id, 1)], PaymentMode.PREPAID
    )
    response = client.post(
        f"/sellers/seller-a/orders/{order.id}/approve-dispatch",
        json={"expected_version": 1},
        headers=HEADERS,
    )
    assert response.status_code == 409
    assert response.json()["code"] == "payment_required"


def test_unconfigured_backend_fails_closed() -> None:
    client = TestClient(create_app(Settings(app_env="test")))
    assert client.get("/health").status_code == 200
    assert client.get("/sellers/seller-a/products", headers=HEADERS).status_code == 503


def test_statement_import_replay_and_conflict(
    backend: tuple[TestClient, CommerceService],
) -> None:
    client, service = backend
    service.reference_key = b"synthetic-reference-key-for-tests-only"
    payload = {
        "source": "csv",
        "csv_text": "txn_id,amount,timestamp\nTXN-A1,5000,2026-12-01T12:00:00+05:00\n",
    }
    url = "/sellers/seller-a/statements/import"
    first = client.post(url, json=payload, headers=HEADERS)
    assert first.status_code == 201
    assert first.json()["imported_rows"] == 1
    assert client.post(url, json=payload, headers=HEADERS).json() == first.json()
    assert (
        client.post(
            url, json=payload | {"status": "confirmed"}, headers=HEADERS
        ).status_code
        == 422
    )
    assert (
        client.post(
            url, json=payload, headers={"Authorization": HEADERS["Authorization"]}
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/sellers/seller-b/statements/import", json=payload, headers=HEADERS
        ).status_code
        == 404
    )


def test_statement_import_requires_key_and_rejects_unsupported_sms(
    backend: tuple[TestClient, CommerceService],
) -> None:
    client, _ = backend
    url = "/sellers/seller-a/statements/import"
    assert (
        client.post(
            url, json={"source": "csv", "csv_text": "a,b,c"}, headers=HEADERS
        ).status_code
        == 503
    )
    assert (
        client.post(
            url, json={"source": "sms", "csv_text": "synthetic"}, headers=HEADERS
        ).status_code
        == 422
    )
