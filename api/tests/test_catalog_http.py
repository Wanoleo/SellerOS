import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from api.domain.models import DomainError
from api.settings import Settings
from api.tests.test_catalog_management import setup


class Verifier:
    def verify(self, token: str) -> str:
        if token not in {"owner", "staff"}:
            raise DomainError("unauthorized", "Invalid authentication token", 401)
        return token


def test_staff_cannot_create_a_product_or_choose_its_price_floor() -> None:
    service, repo, _, _ = setup()
    client = TestClient(
        create_app(
            Settings(app_env="test"), commerce=service, token_verifier=Verifier()
        )
    )
    with repo.transaction("seller") as data:
        products, audit = dict(data.products), data.audit
    response = client.post(
        "/sellers/seller/products",
        json={
            "name": "Unapproved catalog entry",
            "price_paisa": 100,
            "floor_price_paisa": 0,
            "stock": 100,
        },
        headers={"Authorization": "Bearer staff", "Idempotency-Key": "staff-create"},
    )
    assert response.status_code == 403
    with repo.transaction("seller") as data:
        assert data.products == products and data.audit == audit


def test_catalog_get_update_archive_restore_and_cors() -> None:
    service, _, _, product = setup()
    client = TestClient(
        create_app(
            Settings(app_env="test"), commerce=service, token_verifier=Verifier()
        )
    )
    headers = {
        "Authorization": "Bearer owner",
        "Idempotency-Key": "update",
        "Origin": "http://localhost:5173",
    }
    url = f"/sellers/seller/products/{product.id}"
    assert client.get(url, headers=headers).json()["available_stock"] == 3
    payload = {
        "expected_version": 1,
        "name": "Updated box",
        "price_paisa": 600000,
        "floor_price_paisa": 550000,
        "stock": 5,
        "low_stock_threshold": 2,
        "archived": False,
    }
    updated = client.put(url, json=payload, headers=headers)
    assert updated.status_code == 200 and updated.json()["version"] == 2
    assert updated.json()["low_stock"] is False
    assert client.put(url, json=payload, headers=headers).json() == updated.json()
    deleted = client.request(
        "DELETE",
        url,
        json={"expected_version": 2},
        headers=headers | {"Idempotency-Key": "archive"},
    )
    assert deleted.status_code == 200 and deleted.json()["archived"] is True
    assert client.get(url, headers=headers).json()["archived"] is True
    restored = client.put(
        url,
        json=payload | {"expected_version": 3},
        headers=headers | {"Idempotency-Key": "restore"},
    )
    assert restored.status_code == 200 and restored.json()["archived"] is False
    for method in ("PUT", "DELETE"):
        preflight = client.options(
            url,
            headers={
                "Origin": headers["Origin"],
                "Access-Control-Request-Method": method,
            },
        )
        assert preflight.status_code == 200


@pytest.mark.parametrize(
    "case,status",
    [
        ("staff", 403),
        ("tenant", 404),
        ("stale", 409),
        ("reserved_field", 422),
        ("boolean_threshold", 422),
        ("missing_archive_flag", 422),
        ("below_floor", 422),
    ],
)
def test_catalog_update_errors_are_safe_and_atomic(case: str, status: int) -> None:
    service, repo, _, product = setup()
    client = TestClient(
        create_app(
            Settings(app_env="test"), commerce=service, token_verifier=Verifier()
        )
    )
    headers = {"Authorization": "Bearer owner", "Idempotency-Key": "update"}
    payload: dict[str, object] = {
        "expected_version": 1,
        "name": "Updated box",
        "price_paisa": 600000,
        "floor_price_paisa": 550000,
        "stock": 5,
        "low_stock_threshold": 2,
        "archived": False,
    }
    sid = "seller"
    if case == "staff":
        headers["Authorization"] = "Bearer staff"
    elif case == "tenant":
        sid = "other"
    elif case == "stale":
        payload["expected_version"] = 2
    elif case == "reserved_field":
        payload["reserved"] = 0
    elif case == "boolean_threshold":
        payload["low_stock_threshold"] = True
    elif case == "missing_archive_flag":
        payload.pop("archived")
    else:
        payload["floor_price_paisa"] = 700000
    response = client.put(
        f"/sellers/{sid}/products/{product.id}", json=payload, headers=headers
    )
    assert response.status_code == status
    assert response.json()["request_id"] == response.headers["x-request-id"]
    with repo.transaction("seller") as data:
        assert data.products[product.id] == product
