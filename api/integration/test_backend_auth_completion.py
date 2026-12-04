from api.domain.models import Actor, Role
from api.integration.test_firebase_auth_integration import Session, headers
from api.integration.test_firebase_auth_integration import session as session  # noqa: PLC0414 -- shared pytest fixture re-export
from api.tests.test_jobs import Clock
from api.tests.test_voice import wav


def test_real_auth_customer_voice_and_fresh_owner_erasure(session: Session) -> None:
    base = f"/sellers/{session.sid}"
    owner = Actor(session.owner_uid, session.sid, Role.OWNER)
    owner_headers = headers(session.owner_token)
    profile = session.client.put(
        base + "/customers/customer",
        headers=owner_headers,
        json={"expected_version": 0, "name": "Synthetic Buyer", "phone": "03001234567"},
    )
    assert profile.status_code == 200, profile.text
    assert profile.json()["phone"] == "+923001234567"
    assert (
        session.client.get(
            base + "/privacy/export?collection=customers",
            headers=headers(session.staff_token),
        ).status_code
        == 403
    )
    assert (
        session.client.get(
            base + "/privacy/export?collection=customers", headers=owner_headers
        ).status_code
        == 200
    )
    session.app.state.messages.open_simulated_conversation(
        owner, "voice-conversation", "conversation", "customer"
    )
    uploaded = session.client.post(
        base + "/conversations/conversation/voice",
        content=wav(),
        headers=owner_headers
        | {"Content-Type": "audio/wav", "Idempotency-Key": "voice-upload"},
    )
    assert uploaded.status_code == 201, uploaded.text
    voice_id = uploaded.json()["id"]
    assert (
        session.client.get(
            base + f"/voice/{voice_id}/content", headers=owner_headers
        ).content
        == wav()
    )
    clock = Clock()
    session.app.state.privacy.clock = clock
    requested = session.client.post(
        base + "/privacy/erasure",
        headers=owner_headers | {"Idempotency-Key": "erase"},
        json={"confirm": True, "reason": "Synthetic offboarding"},
    )
    assert requested.status_code == 202, requested.text
    record = requested.json()
    assert (
        session.client.get(
            base + "/customers/customer", headers=owner_headers
        ).status_code
        == 404
    )
    clock.advance(16)
    for step in range(20):
        response = session.client.post(
            base + f"/privacy/erasure/{record['id']}/advance",
            headers=owner_headers | {"Idempotency-Key": f"erase-step-{step}"},
            json={"expected_version": record["version"]},
        )
        assert response.status_code == 202, response.text
        record = response.json()
        if record["phase"] == "complete":
            break
    assert record["phase"] == "complete"
    assert (
        session.client.get(
            base + f"/privacy/erasure/{record['id']}", headers=owner_headers
        ).status_code
        == 200
    )


def test_real_auth_backend_workflows_and_owner_settings(session: Session) -> None:
    from api.services.payments import PaymentService

    payments: PaymentService = session.app.state.commerce
    owner = Actor(session.owner_uid, session.sid, Role.OWNER)
    product = payments.create_product(
        owner, "costed", "Synthetic box", 500000, 470000, 3, unit_cost_paisa=300000
    )
    base = f"/sellers/{session.sid}"
    owner_headers = headers(session.owner_token)
    created = session.client.post(
        base + "/orders",
        headers=owner_headers,
        json={
            "customer_id": "synthetic-customer",
            "items": [{"product_id": product.id, "quantity": 1}],
            "payment_mode": "COD",
            "confirmed": True,
        },
    )
    assert created.status_code == 201
    oid = created.json()["id"]
    for path in (
        "metrics",
        "summary/daily",
        "inventory/recommendations",
        "drafts",
        "statements",
        "settings/business",
    ):
        assert (
            session.client.get(
                base + "/" + path, headers=headers(session.staff_token)
            ).status_code
            == 200
        )
        assert (
            session.client.get(
                base + "/" + path, headers=headers(session.outsider_token)
            ).status_code
            == 404
        )
    settings_body = {"expected_version": 1, "language": "ur"}
    assert (
        session.client.put(
            base + "/settings/business",
            json=settings_body,
            headers=headers(session.staff_token),
        ).status_code
        == 403
    )
    assert (
        session.client.put(
            base + "/settings/business", json=settings_body, headers=owner_headers
        ).status_code
        == 200
    )
    assert (
        session.client.get(
            base + f"/orders/{oid}/shipment", headers=owner_headers
        ).status_code
        == 404
    )
