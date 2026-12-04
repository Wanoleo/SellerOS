import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from api.domain.customers import CustomerProfile
from api.services.commerce import CommerceService
from api.settings import Settings
from api.tests.test_messages import setup
from api.tests.test_payment_override_http import Verifier


@pytest.mark.parametrize(
    "case,expected",
    [
        ("valid", 201),
        ("missing_customer", 404),
        ("tenant", 404),
        ("disabled", 403),
        ("wrong_seller", 403),
        ("extra_field", 422),
    ],
)
def test_simulated_conversation_is_explicit_scoped_and_does_not_enable_dispatch(
    case: str, expected: int
) -> None:
    messages, jobs, repo, owner = setup()
    repo.run(
        owner.seller_id,
        lambda u: u.put_customer(
            CustomerProfile(
                "customer", None, "synthetic-sealed", "en", messages.clock.now()
            )
        ),
    )
    config = Settings(
        app_env="test",
        chat_simulator_enabled=case != "disabled",
        chat_simulator_seller_id="other" if case == "wrong_seller" else owner.seller_id,
    )
    commerce = CommerceService(repo, clock=messages.clock)
    app = create_app(config, commerce=commerce, jobs=jobs, token_verifier=Verifier())
    client = TestClient(app)
    data = {"customer_id": "missing" if case == "missing_customer" else "customer"}
    if case == "extra_field":
        data["seller_id"] = "other"
    sid = "other" if case == "tenant" else owner.seller_id
    headers = {"Authorization": "Bearer owner", "Idempotency-Key": "start"}
    result = client.post(f"/sellers/{sid}/conversations", json=data, headers=headers)
    assert result.status_code == expected
    assert not commerce.demo_enabled and not app.state.operations.demo_enabled
    if expected == 201:
        assert result.json()["simulated"] is True
        assert (
            client.post(
                f"/sellers/{sid}/conversations", json=data, headers=headers
            ).json()
            == result.json()
        )
        assert "sales_state" not in result.json()
