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


def test_messages_http_accepts_text_and_deduplicates_new_request_keys() -> None:
    _, jobs, repo, _ = setup()
    app = create_app(
        Settings(app_env="test", demo_enabled=True),
        commerce=CommerceService(repo),
        jobs=jobs,
        token_verifier=Verifier(),
    )
    client = TestClient(app)
    headers = {"Authorization": "Bearer staff", "Idempotency-Key": "message"}
    payload = {
        "type": "text",
        "text": "Mujhe do boxes chahiye",
        "client_message_id": "client-one",
    }
    url = "/sellers/seller/conversations/conversation/messages"
    response = client.post(url, json=payload, headers=headers)
    assert response.status_code == 202 and set(response.json()) == {"run_id"}
    assert (
        client.post(
            url, json=payload, headers=headers | {"Idempotency-Key": "new-key"}
        ).json()
        == response.json()
    )
    with repo.transaction("seller") as data:
        assert len(data.messages) == len(data.outbox) == 1
        assert not data.orders and not data.allocations


@pytest.mark.parametrize(
    "case,status",
    [
        ("unauthenticated", 401),
        ("tenant", 404),
        ("conversation", 404),
        ("role", 422),
        ("image", 422),
        ("blank", 422),
        ("client_path", 422),
        ("simulation_disabled", 403),
    ],
)
def test_messages_http_denials_store_nothing(case: str, status: int) -> None:
    _, jobs, repo, _ = setup()
    app = create_app(
        Settings(app_env="test", demo_enabled=case != "simulation_disabled"),
        commerce=CommerceService(repo),
        jobs=jobs,
        token_verifier=Verifier(),
    )
    client = TestClient(app)
    headers = {"Authorization": "Bearer owner", "Idempotency-Key": "message"}
    payload = {"type": "text", "text": "Hello", "client_message_id": "client-one"}
    sid, cid = "seller", "conversation"
    if case == "unauthenticated":
        headers.pop("Authorization")
    elif case == "tenant":
        sid = "other"
    elif case == "conversation":
        cid = "missing"
    elif case == "role":
        payload["role"] = "system"
    elif case == "image":
        payload["type"] = "image"
    elif case == "blank":
        payload["text"] = "   "
    elif case == "client_path":
        payload["client_message_id"] = "../other"
    response = client.post(
        f"/sellers/{sid}/conversations/{cid}/messages", json=payload, headers=headers
    )
    assert response.status_code == status
    assert response.json()["request_id"] == response.headers["x-request-id"]
    with repo.transaction("seller") as data:
        assert not data.messages and not data.outbox
