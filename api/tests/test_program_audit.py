"""Regressions found during the backend/web audit; all data is synthetic."""

from datetime import date

import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from api.domain.models import DomainError, PaymentMode
from api.services.insights import InsightService
from api.services.statement_csv import parse_csv, parse_time
from api.settings import Settings
from api.tests.test_payments import setup


@pytest.mark.parametrize(
    "timestamp", ["0001-01-01T00:00:00+05:00", "9999-12-31T23:59:59-05:00"]
)
def test_unrepresentable_utc_timestamp_is_a_validation_error(timestamp: str) -> None:
    with pytest.raises(DomainError) as invalid:
        parse_time(timestamp)
    assert invalid.value.code == "invalid_time"
    parsed = parse_csv(f"reference,amount,timestamp\nSYNTHETIC,1,{timestamp}\n")
    assert not parsed.rows
    assert parsed.errors[0].code == "invalid_time"


def test_out_of_range_report_date_fails_as_validation() -> None:
    payments, repo, actor, _ = setup()
    with pytest.raises(DomainError) as invalid:
        InsightService(repo, clock=payments.clock).metrics(actor, date.min)
    assert invalid.value.status == 422


def test_report_does_not_send_rounded_money_to_javascript() -> None:
    payments, repo, actor, _ = setup()
    maximum = 9_007_199_254_740_991
    product = payments.create_product(
        actor, "large-product", "Synthetic", maximum, 0, 2
    )
    payments.confirm_order(
        actor, "one", "customer", [(product.id, 1)], PaymentMode.PREPAID
    )
    # A single maximum-sized value is still exact and supported.
    assert InsightService(repo).metrics(actor)["pending_payment_paisa"] == maximum
    payments.confirm_order(
        actor, "two", "customer", [(product.id, 1)], PaymentMode.PREPAID
    )
    with pytest.raises(DomainError) as overflow:
        InsightService(repo).metrics(actor)
    assert overflow.value.code == "report_overflow"
    assert overflow.value.status == 503


@pytest.mark.parametrize("allowed", [True, False])
def test_unexpected_errors_keep_cors_only_for_the_allowed_browser(
    allowed: bool,
) -> None:
    origin = "https://seller.example"
    app = create_app(Settings(app_env="test", allowed_origins=[origin]))

    @app.get("/audit-failure")
    def fail() -> None:
        raise RuntimeError("synthetic private diagnostic")

    with TestClient(app) as client:
        response = client.get(
            "/audit-failure",
            headers={"Origin": origin if allowed else "https://untrusted.example"},
        )
    assert response.status_code == 500
    assert "synthetic private diagnostic" not in response.text
    assert response.json()["request_id"] == response.headers["X-Request-ID"]
    assert response.headers.get("Access-Control-Allow-Origin") == (
        origin if allowed else None
    )
