"""Full HTTP checks for the developer's combined terminal run."""

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from api.settings import Settings
from api.tests.test_conversation_reads_http import Verifier
from api.tests.test_payments import setup


def client() -> tuple[TestClient, str]:
    payments, _, _, pid = setup()
    return TestClient(
        create_app(
            Settings(app_env="test", demo_enabled=True),
            commerce=payments,
            token_verifier=Verifier(),
        )
    ), pid


def test_seller_http_order_lifecycle_metrics_and_settings() -> None:
    http, pid = client()
    headers = {"Authorization": "Bearer owner", "Idempotency-Key": "create"}
    payload = {
        "customer_id": "customer",
        "items": [{"product_id": pid, "quantity": 1}],
        "payment_mode": "COD",
        "confirmed": True,
    }
    created = http.post("/sellers/seller/orders", json=payload, headers=headers)
    assert created.status_code == 201
    assert (
        http.post("/sellers/seller/orders", json=payload, headers=headers).json()
        == created.json()
    )
    order = created.json()
    oid = order["id"]
    approved = http.post(
        f"/sellers/seller/orders/{oid}/approve-dispatch",
        json={"expected_version": order["version"]},
        headers=headers,
    )
    assert approved.status_code == 200
    current = http.get(f"/sellers/seller/orders/{oid}", headers=headers).json()
    dispatched = http.post(
        f"/sellers/seller/orders/{oid}/dispatch",
        json={"expected_version": current["version"]},
        headers=headers,
    )
    assert dispatched.status_code == 200
    delivered = http.post(
        f"/sellers/seller/orders/{oid}/deliver",
        json={"expected_version": dispatched.json()["version"]},
        headers=headers,
    )
    assert delivered.status_code == 200 and delivered.json()["status"] == "DELIVERED"
    assert (
        http.get("/sellers/seller/metrics", headers=headers).json()[
            "fulfilled_revenue_paisa"
        ]
        == 500000
    )
    assert (
        http.get(f"/sellers/seller/orders/{oid}/shipment", headers=headers).json()[
            "simulated"
        ]
        is True
    )
    updated = http.put(
        "/sellers/seller/settings/business",
        json={"expected_version": 1, "language": "ur", "max_discount_bps": 500},
        headers=headers,
    )
    assert updated.status_code == 200 and updated.json()["version"] == 2


@pytest.mark.parametrize(
    "path",
    [
        "metrics",
        "summary/daily",
        "inventory/recommendations",
        "settings/business",
        "claims",
        "drafts",
        "statements",
        "customers/customer/orders",
        "feed",
    ],
)
def test_new_reads_require_authentication_and_tenant_membership(path: str) -> None:
    http, _ = client()
    assert http.get(f"/sellers/seller/{path}").status_code == 401
    response = http.get(
        f"/sellers/other/{path}", headers={"Authorization": "Bearer owner"}
    )
    assert response.status_code == 404


def test_sms_proposal_http_confirm_and_unknown_write_fields() -> None:
    http, pid = client()
    headers = {"Authorization": "Bearer owner", "Idempotency-Key": "sms"}
    proposed = http.post(
        "/sellers/seller/statements/proposals",
        headers=headers,
        json={
            "source": "sms",
            "rows": [
                {
                    "reference": "TXN-A1",
                    "amount_paisa": 500000,
                    "timestamp": "2026-12-01T07:00:00Z",
                    "sender_last4": "1234",
                }
            ],
        },
    )
    assert (
        proposed.status_code == 201 and proposed.json()["status"] == "pending_confirm"
    )
    iid = proposed.json()["id"]
    confirmed = http.post(
        f"/sellers/seller/statements/{iid}/confirm",
        headers=headers,
        json={"expected_version": 1},
    )
    assert confirmed.status_code == 200 and confirmed.json()["source"] == "sms"
    bad = http.post(
        "/sellers/seller/orders",
        headers=headers,
        json={
            "customer_id": "customer",
            "items": [{"product_id": pid, "quantity": 1}],
            "payment_mode": "PREPAID",
            "confirmed": True,
            "payment_status": "VERIFIED",
        },
    )
    assert bad.status_code == 422
