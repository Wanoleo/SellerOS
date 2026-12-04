"""Real Auth emulator tokens through the actual configured FastAPI boundary."""

import os
from collections.abc import Iterator
from dataclasses import dataclass
from uuid import uuid4

import httpx
import pytest
from fastapi import FastAPI, Request
from fastapi.security import HTTPAuthorizationCredentials
from fastapi.testclient import TestClient
from firebase_admin import auth  # type: ignore[import-untyped]  # Untyped SDK

from api.bootstrap import create_emulator_app
from api.domain.models import DomainError, Role
from api.http import actor as resolve_actor
from api.settings import Settings


@dataclass(frozen=True)
class Session:
    client: TestClient
    sid: str
    owner_uid: str
    owner_token: str
    staff_token: str
    outsider_token: str
    app: FastAPI


@pytest.fixture
def session() -> Iterator[Session]:
    app = create_emulator_app(
        Settings(
            app_env="test",
            demo_enabled=True,
            llm_mode="fake",
            firebase_project_id="demo-selleros-local",
        )
    )
    firebase_app = app.state.firebase_app
    sid = "auth-" + uuid4().hex
    tokens: dict[str, str] = {}
    uids: dict[str, str] = {}
    try:
        for role in ("owner", "staff", "outsider"):
            uid = uuid4().hex
            email = f"synthetic-{uid}@example.invalid"
            password = "synthetic-emulator-only-password"
            auth.create_user(uid=uid, email=email, password=password, app=firebase_app)
            if role != "outsider":
                app.state.commerce.repo.client.collection("sellers").document(
                    sid
                ).collection("members").document(uid).set({"role": role})
            if role == "staff":
                # Even an Auth custom claim cannot grant a database owner role.
                auth.set_custom_user_claims(
                    uid, {"role": "owner", "seller_id": sid}, app=firebase_app
                )
            endpoint = os.environ["FIREBASE_AUTH_EMULATOR_HOST"]
            response = httpx.post(
                f"http://{endpoint}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword",
                params={"key": "synthetic-api-key"},
                json={"email": email, "password": password, "returnSecureToken": True},
                timeout=10,
                trust_env=False,
            )
            assert response.status_code == 200
            tokens[role] = response.json()["idToken"]
            uids[role] = uid
        with TestClient(app) as client:
            yield Session(
                client,
                sid,
                uids["owner"],
                tokens["owner"],
                tokens["staff"],
                tokens["outsider"],
                app,
            )
    finally:
        app.state.close_resources()


def headers(token: str) -> dict[str, str]:
    return {
        "Authorization": "Bearer " + token,
        "Idempotency-Key": "synthetic-auth-test",
    }


def test_auth_emulator_owner_can_use_configured_api(session: Session) -> None:
    result = session.client.post(
        f"/sellers/{session.sid}/products",
        headers=headers(session.owner_token),
        json={
            "name": "Synthetic box",
            "price_paisa": 500000,
            "floor_price_paisa": 470000,
            "stock": 2,
        },
    )
    assert result.status_code == 201
    listing = session.client.get(
        f"/sellers/{session.sid}/products", headers=headers(session.owner_token)
    )
    assert listing.status_code == 200 and len(listing.json()["items"]) == 1


def test_auth_emulator_catalog_management_checks_current_owner_role(
    session: Session,
) -> None:
    created = session.client.post(
        f"/sellers/{session.sid}/products",
        headers=headers(session.owner_token),
        json={
            "name": "Synthetic box",
            "price_paisa": 500000,
            "floor_price_paisa": 470000,
            "stock": 3,
        },
    )
    assert created.status_code == 201
    url = f"/sellers/{session.sid}/products/{created.json()['id']}"
    payload = {
        "expected_version": 1,
        "name": "Updated synthetic box",
        "price_paisa": 600000,
        "floor_price_paisa": 550000,
        "stock": 5,
        "low_stock_threshold": 2,
        "archived": False,
    }
    denied = session.client.put(url, json=payload, headers=headers(session.staff_token))
    assert denied.status_code == 403
    updated = session.client.put(
        url, json=payload, headers=headers(session.owner_token)
    )
    assert updated.status_code == 200 and updated.json()["version"] == 2
    archived = session.client.request(
        "DELETE",
        url,
        json={"expected_version": 2},
        headers=headers(session.owner_token),
    )
    assert archived.status_code == 200 and archived.json()["archived"] is True
    assert (
        archived.json()["available_stock"] == 5
        and archived.json()["low_stock"] is False
    )


def test_auth_emulator_message_ingestion_uses_persisted_conversation(
    session: Session,
) -> None:
    from api.domain.models import Actor
    from api.services.messages import MessageService

    service: MessageService = session.app.state.messages
    service.open_simulated_conversation(
        Actor(session.owner_uid, session.sid, Role.OWNER),
        "open",
        "conversation",
        "customer",
    )
    url = f"/sellers/{session.sid}/conversations/conversation/messages"
    payload = {
        "type": "text",
        "text": "Synthetic customer message",
        "client_message_id": "client-one",
    }
    response = session.client.post(
        url, json=payload, headers=headers(session.staff_token)
    )
    assert response.status_code == 202
    assert (
        session.client.post(
            url, json=payload, headers=headers(session.staff_token)
        ).json()
        == response.json()
    )
    denied = session.client.post(
        url, json=payload, headers=headers(session.outsider_token)
    )
    assert denied.status_code == 404
    assert (
        session.app.state.commerce.repo.run(
            session.sid, lambda uow: uow.get_queue_size()
        )
        == 1
    )


def test_auth_emulator_staff_custom_claim_does_not_grant_owner(
    session: Session,
) -> None:
    app = session.app
    who = resolve_actor(
        session.sid,
        Request({"type": "http", "app": app}),
        HTTPAuthorizationCredentials(scheme="Bearer", credentials=session.staff_token),
    )
    assert who.role == Role.STAFF
    with pytest.raises(DomainError) as denied:
        app.state.commerce.authorize(who, owner_only=True)
    assert denied.value.status == 403
    assert (
        session.client.get(
            f"/sellers/{session.sid}/products", headers=headers(session.staff_token)
        ).status_code
        == 200
    )


def test_auth_emulator_rejects_invalid_or_wrong_membership(session: Session) -> None:
    url = f"/sellers/{session.sid}/products"
    assert session.client.get(url).status_code == 401
    assert session.client.get(url, headers=headers("not-a-token")).status_code == 401
    assert (
        session.client.get(url, headers=headers(session.outsider_token)).status_code
        == 404
    )
    assert (
        session.client.get(
            f"/sellers/other-{session.sid}/products",
            headers=headers(session.owner_token),
        ).status_code
        == 404
    )


def test_auth_emulator_disabled_user_token_is_rejected(session: Session) -> None:
    auth.update_user(
        session.owner_uid, disabled=True, app=session.app.state.firebase_app
    )
    result = session.client.get(
        f"/sellers/{session.sid}/products", headers=headers(session.owner_token)
    )
    assert result.status_code == 401


def test_synthetic_seed_is_repeatable_without_duplicate_reservations() -> None:
    from api.local_seed import seed_local_demo
    from api.repo.local import emulator_repository

    config = Settings(
        app_env="test",
        demo_enabled=True,
        llm_mode="fake",
        firebase_project_id="demo-selleros-local",
    )
    first = seed_local_demo(config)
    second = seed_local_demo(config)
    assert first["product_id"] == second["product_id"]
    assert first["order_id"] == second["order_id"]
    repo = emulator_repository("demo-selleros-local")
    try:
        product = repo.run(
            first["seller_id"], lambda uow: uow.get_product(first["product_id"])
        )
        assert product is not None and product.stock == 10 and product.reserved == 1
    finally:
        repo.client.close()


def test_synthetic_api_rejects_non_loopback_clients(session: Session) -> None:
    client = TestClient(session.app, client=("203.0.113.10", 12345))
    response = client.get("/health")
    assert response.status_code == 403 and response.json()["code"] == "local_only"
    assert response.headers["x-request-id"] == response.json()["request_id"]


def test_auth_emulator_receipt_upload_and_private_content(session: Session) -> None:
    from api.tests.test_evidence import png

    url = f"/sellers/{session.sid}/evidence"
    response = session.client.post(
        url,
        content=png(),
        headers=headers(session.staff_token) | {"Content-Type": "image/png"},
    )
    assert response.status_code == 201 and response.json()["status"] == "ready"
    assert "file_ref" not in response.json()
    content_url = url + "/" + response.json()["id"] + "/content"
    private = session.client.get(content_url, headers=headers(session.owner_token))
    assert private.status_code == 200 and private.content == png()
    assert session.client.get(content_url).status_code == 401
    assert (
        session.client.get(
            content_url, headers=headers(session.outsider_token)
        ).status_code
        == 404
    )


def test_auth_emulator_conversation_history_and_job_reads(session: Session) -> None:
    from api.domain.models import Actor
    from api.services.messages import MessageService

    service: MessageService = session.app.state.messages
    owner = Actor(session.owner_uid, session.sid, Role.OWNER)
    service.open_simulated_conversation(owner, "open", "conversation", "customer")
    job = service.ingest_text(
        owner, "message", "conversation", "client", "Synthetic private message"
    )
    urls = [
        f"/sellers/{session.sid}/conversations",
        f"/sellers/{session.sid}/conversations/conversation",
        f"/sellers/{session.sid}/conversations/conversation/messages",
        f"/sellers/{session.sid}/jobs/{job.id}",
    ]
    for url in urls:
        assert (
            session.client.get(url, headers=headers(session.staff_token)).status_code
            == 200
        )
        assert (
            session.client.get(url, headers=headers(session.outsider_token)).status_code
            == 404
        )
    public = session.client.get(urls[-1], headers=headers(session.owner_token))
    assert public.json()["status"] == "queued"
    assert (
        "lease_token" not in public.json()
        and "Synthetic private message" not in public.text
    )
