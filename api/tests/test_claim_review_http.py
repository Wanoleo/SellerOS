import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from api.domain.models import Role
from api.services.jobs import JobService
from api.settings import Settings
from api.tests.test_claim_review import flagged
from api.tests.test_payment_override_http import Verifier


@pytest.mark.parametrize(
    "case,status",
    [
        ("valid", 201),
        ("staff", 403),
        ("unauthenticated", 401),
        ("tenant", 404),
        ("unconfirmed", 422),
        ("missing_confirmation", 422),
        ("extra_status", 422),
        ("naive_time", 422),
        ("stale", 409),
        ("boolean_version", 422),
    ],
)
def test_review_http_is_strict_owner_attestation(case: str, status: int) -> None:
    payments, repo, owner, old = flagged()
    repo.seed_member(owner.seller_id, "staff", Role.STAFF)
    jobs = JobService(repo)
    payments.claim_scheduler = jobs.stage_claim_event
    client = TestClient(
        create_app(
            Settings(app_env="test"),
            commerce=payments,
            jobs=jobs,
            token_verifier=Verifier(),
        )
    )
    payload: dict[str, object] = {
        "expected_version": old.version,
        "expected_order_version": payments.get_order(owner, old.order_id).version,
        "reference": "TXN-A1",
        "amount_paisa": 500000,
        "timestamp": old.ts.isoformat(),
        "sender_last4": "1234",
        "reason": "Reviewed receipt observations",
        "confirmed": True,
    }
    headers = {"Authorization": "Bearer owner", "Idempotency-Key": "review"}
    sid = owner.seller_id
    if case == "staff":
        headers["Authorization"] = "Bearer staff"
    elif case == "unauthenticated":
        headers.pop("Authorization")
    elif case == "tenant":
        sid = "other"
    elif case == "unconfirmed":
        payload["confirmed"] = False
    elif case == "missing_confirmation":
        payload.pop("confirmed")
    elif case == "extra_status":
        payload["advisory_hold"] = False
    elif case == "naive_time":
        payload["timestamp"] = "2026-12-01T12:00:00"
    elif case == "stale":
        payload["expected_order_version"] = 999
    elif case == "boolean_version":
        payload["expected_version"] = True
    response = client.post(
        f"/sellers/{sid}/claims/{old.id}/review", headers=headers, json=payload
    )
    assert response.status_code == status
    with repo.transaction(owner.seller_id) as state:
        assert not state.allocations
        if status == 201:
            assert response.json()["reviewed_from"] == old.id
            assert len(state.approvals) == 1 and len(state.outbox) == 1
        else:
            assert (
                len(state.payment_claims) == 1
                and not state.approvals
                and not state.outbox
            )
