import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from api.domain.models import DomainError
from api.settings import Settings
from api.tests.test_payment_override import setup


class Verifier:
    def verify(self, token: str) -> str:
        if token not in {"owner", "staff"}:
            raise DomainError("unauthorized", "Invalid authentication token", 401)
        return token


def test_override_http_returns_stable_run_without_verifying_payment() -> None:
    jobs, payments, repo, owner, oid, version = setup()
    app = create_app(
        Settings(app_env="test"),
        commerce=payments,
        jobs=jobs,
        token_verifier=Verifier(),
    )
    client = TestClient(app)
    headers = {"Authorization": "Bearer owner", "Idempotency-Key": "override"}
    payload = {
        "expected_version": version,
        "reason": "Please reconsider merchant records",
    }
    url = f"/sellers/seller/orders/{oid}/override-payment"
    before = payments.get_order(owner, oid)
    response = client.post(url, json=payload, headers=headers)
    assert response.status_code == 202
    assert set(response.json()) == {"run_id"}
    assert client.post(url, json=payload, headers=headers).json() == response.json()
    assert payments.get_order(owner, oid) == before
    with repo.transaction("seller") as data:
        assert len(data.approvals) == len(data.outbox) == 1
        assert not data.allocations


@pytest.mark.parametrize(
    "case,status",
    [
        ("unauthenticated", 401),
        ("staff", 403),
        ("tenant", 404),
        ("blank_reason", 422),
        ("stale", 409),
        ("unknown_field", 422),
        ("missing_key", 422),
        ("boolean_version", 422),
    ],
)
def test_override_http_denials_leave_no_approval_or_job(case: str, status: int) -> None:
    jobs, payments, repo, _, oid, version = setup()
    client = TestClient(
        create_app(
            Settings(app_env="test"),
            commerce=payments,
            jobs=jobs,
            token_verifier=Verifier(),
        )
    )
    headers = {"Authorization": "Bearer owner", "Idempotency-Key": "override"}
    payload: dict[str, object] = {
        "expected_version": version,
        "reason": "Review merchant records",
    }
    sid = "seller"
    if case == "unauthenticated":
        headers.pop("Authorization")
    elif case == "staff":
        headers["Authorization"] = "Bearer staff"
    elif case == "tenant":
        sid = "other"
    elif case == "blank_reason":
        payload["reason"] = "  "
    elif case == "stale":
        payload["expected_version"] = version - 1
    elif case == "unknown_field":
        payload["payment_status"] = "VERIFIED"
    elif case == "missing_key":
        headers.pop("Idempotency-Key")
    elif case == "boolean_version":
        payload["expected_version"] = True
    response = client.post(
        f"/sellers/{sid}/orders/{oid}/override-payment", json=payload, headers=headers
    )
    assert response.status_code == status
    assert response.json()["request_id"] == response.headers["x-request-id"]
    with repo.transaction("seller") as data:
        assert not data.approvals and not data.outbox
