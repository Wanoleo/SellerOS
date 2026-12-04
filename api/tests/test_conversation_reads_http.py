import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from api.domain.models import DomainError
from api.services.commerce import CommerceService
from api.settings import Settings
from api.tests.test_messages import setup


class Verifier:
    def verify(self, token: str) -> str:
        if token not in {"owner", "staff"}:
            raise DomainError("unauthorized", "Invalid authentication token", 401)
        return token


def test_conversation_history_and_job_polling_contract() -> None:
    messages, jobs, repo, owner = setup()
    for i in range(3):
        messages.ingest_text(
            owner, f"request-{i}", "conversation", f"client-{i}", f"Message {i}"
        )
    client = TestClient(
        create_app(
            Settings(app_env="test", demo_enabled=True),
            commerce=CommerceService(repo),
            jobs=jobs,
            token_verifier=Verifier(),
        )
    )
    headers = {"Authorization": "Bearer staff"}
    listing = client.get("/sellers/seller/conversations", headers=headers)
    assert listing.status_code == 200
    assert listing.json()["items"][0]["simulated"] is True
    detail = client.get("/sellers/seller/conversations/conversation", headers=headers)
    assert detail.json()["customer_id"] == "customer"
    url = "/sellers/seller/conversations/conversation/messages"
    first = client.get(url, params={"limit": 2}, headers=headers)
    assert first.status_code == 200
    assert [item["sequence"] for item in first.json()["items"]] == [1, 2]
    second = client.get(
        url, params={"limit": 2, "cursor": first.json()["next_cursor"]}, headers=headers
    )
    assert [item["sequence"] for item in second.json()["items"]] == [3]
    assert second.json()["next_cursor"] is None
    job_id = first.json()["items"][0]["run_id"]
    job = client.get(f"/sellers/seller/jobs/{job_id}", headers=headers)
    assert job.status_code == 200 and job.json()["status"] == "queued"
    assert set(job.json()) == {
        "run_id",
        "version",
        "kind",
        "status",
        "accepted_at",
        "deadline",
        "finished_at",
        "attempts",
        "error_code",
        "result_ref",
    }
    assert "lease_token" not in job.text and "Message 0" not in job.text


@pytest.mark.parametrize(
    "resource",
    [
        "conversations",
        "conversations/conversation",
        "conversations/conversation/messages",
        "jobs/job",
    ],
)
@pytest.mark.parametrize("unauthenticated", [True, False])
def test_conversation_and_job_reads_require_membership(
    resource: str, unauthenticated: bool
) -> None:
    _, jobs, repo, _ = setup()
    client = TestClient(
        create_app(
            Settings(app_env="test", demo_enabled=True),
            commerce=CommerceService(repo),
            jobs=jobs,
            token_verifier=Verifier(),
        )
    )
    sid = "seller" if unauthenticated else "other"
    response = client.get(
        f"/sellers/{sid}/{resource}",
        headers={} if unauthenticated else {"Authorization": "Bearer owner"},
    )
    assert response.status_code == (401 if unauthenticated else 404)
    assert response.json()["request_id"] == response.headers["x-request-id"]


def test_read_cursor_and_limit_errors_are_safe() -> None:
    _, jobs, repo, _ = setup()
    client = TestClient(
        create_app(
            Settings(app_env="test", demo_enabled=True),
            commerce=CommerceService(repo),
            jobs=jobs,
            token_verifier=Verifier(),
        )
    )
    headers = {"Authorization": "Bearer owner"}
    url = "/sellers/seller/conversations/conversation/messages"
    for params in ({"limit": "101"}, {"cursor": "missing"}):
        response = client.get(url, params=params, headers=headers)
        assert response.status_code == 422
    assert (
        client.get("/sellers/seller/jobs/missing", headers=headers).status_code == 404
    )
