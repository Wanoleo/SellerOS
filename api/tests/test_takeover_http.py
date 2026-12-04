from fastapi.testclient import TestClient

from api.app import create_app
from api.services.commerce import CommerceService
from api.settings import Settings
from api.tests.test_messages import setup
from api.tests.test_messages_http import Verifier


def test_takeover_and_reply_http_are_authorized_strict_and_versioned() -> None:
    _, jobs, repo, _ = setup()
    client = TestClient(
        create_app(
            Settings(app_env="test", demo_enabled=True),
            commerce=CommerceService(repo),
            jobs=jobs,
            token_verifier=Verifier(),
        )
    )
    headers = {"Authorization": "Bearer staff", "Idempotency-Key": "takeover"}
    url = "/sellers/seller/conversations/conversation"
    payload = {"expected_version": 1, "enabled": True, "reason": "Seller is reviewing"}
    assert client.post(url + "/takeover", json=payload).status_code == 401
    assert (
        client.post(
            url.replace("/seller/", "/other/", 1) + "/takeover",
            json=payload,
            headers=headers,
        ).status_code
        == 404
    )
    assert (
        client.post(
            url + "/takeover", json=payload | {"enabled": "true"}, headers=headers
        ).status_code
        == 422
    )
    paused = client.post(url + "/takeover", json=payload, headers=headers)
    assert paused.status_code == 200 and paused.json()["human_takeover"] is True
    reply = {
        "expected_version": 2,
        "text": "I will check the catalog.",
        "confirmed": False,
    }
    assert (
        client.post(
            url + "/reply", json=reply, headers=headers | {"Idempotency-Key": "reply"}
        ).status_code
        == 422
    )
    posted = client.post(
        url + "/reply",
        json=reply | {"confirmed": True},
        headers=headers | {"Idempotency-Key": "reply-yes"},
    )
    assert (
        posted.status_code == 200 and posted.json()["replies"][-1]["source"] == "human"
    )
    assert "sales_state" not in posted.json()
    assert (
        client.post(
            url + "/takeover",
            json=payload,
            headers=headers | {"Idempotency-Key": "stale"},
        ).status_code
        == 409
    )
