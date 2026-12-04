import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from api.domain.models import PaymentMode
from api.settings import Settings
from api.tests.test_conversation_reads_http import Verifier
from api.tests.test_payments import setup


@pytest.mark.parametrize(
    "root", [{}, {"order_id": "missing"}, {"order_id": "x", "txn_id": "x"}]
)
def test_graph_http_rejects_invalid_roots(root: dict[str, str]) -> None:
    payments, _, _, _ = setup()
    client = TestClient(
        create_app(
            Settings(app_env="test"), commerce=payments, token_verifier=Verifier()
        )
    )
    response = client.get(
        "/sellers/seller/graph", params=root, headers={"Authorization": "Bearer owner"}
    )
    assert response.status_code == (404 if root == {"order_id": "missing"} else 422)


def test_graph_http_contract_and_membership() -> None:
    payments, _, owner, pid = setup()
    order = payments.confirm_order(
        owner, "o", "customer", [(pid, 1)], PaymentMode.PREPAID
    )
    client = TestClient(
        create_app(
            Settings(app_env="test"), commerce=payments, token_verifier=Verifier()
        )
    )
    url = "/sellers/seller/graph"
    assert client.get(url, params={"order_id": order.id}).status_code == 401
    assert (
        client.get(
            "/sellers/other/graph",
            params={"order_id": order.id},
            headers={"Authorization": "Bearer owner"},
        ).status_code
        == 404
    )
    response = client.get(
        url, params={"order_id": order.id}, headers={"Authorization": "Bearer owner"}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["states"][order.id]["payment_status"] == "AWAITING"
    assert body["backfill_required"] is False
    assert all("data" in node and "ts" in node for node in body["nodes"])
    assert {edge["kind"] for edge in body["edges"]} >= {"placed", "reserves"}
    assert response.headers["cache-control"] == "no-store"
