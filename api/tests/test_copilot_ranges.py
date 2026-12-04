from dataclasses import replace
from datetime import UTC, date, datetime

import pytest

from api.domain.models import DomainError, OrderStatus, PaymentMode
from api.services.copilot import ask, question_period
from api.services.insights import InsightService
from api.tests.test_payments import setup


def test_periods_use_pakistan_calendar() -> None:
    # It is Friday in Pakistan while UTC remains Thursday.
    now = datetime(2026, 12, 3, 20, tzinfo=UTC)
    assert question_period("today revenue", now) == (
        date(2026, 12, 4),
        date(2026, 12, 4),
    )
    assert question_period("last 7 days sales", now) == (
        date(2026, 11, 28),
        date(2026, 12, 4),
    )
    assert question_period("this week profit", now) == (
        date(2026, 11, 30),
        date(2026, 12, 4),
    )
    assert question_period("2026-12-01 to 2026-12-03", now) == (
        date(2026, 12, 1),
        date(2026, 12, 3),
    )
    assert question_period("pending payments", now) == (None, None)


def test_bad_or_reversed_dates_do_not_fall_back_to_all_time() -> None:
    now = datetime(2026, 12, 4, tzinfo=UTC)
    for question in ("2026-12-50", "2026-12-04 to 2026-12-01", "last 5000 days"):
        with pytest.raises(DomainError):
            question_period(question, now)


def test_answers_scope_records_and_preserve_server_owned_numbers() -> None:
    commerce, repo, owner, product_id = setup()
    one = commerce.confirm_order(
        owner, "one", "customer", [(product_id, 1)], PaymentMode.COD
    )
    two = commerce.confirm_order(
        owner, "two", "customer", [(product_id, 1)], PaymentMode.COD
    )
    with repo.transaction(owner.seller_id) as data:
        # Read-model fixtures, not a bypass of the tested service transition guard.
        data.orders[one.id] = replace(
            one,
            status=OrderStatus.DISPATCHED,
            confirmed_at=datetime(2026, 12, 3, 8, tzinfo=UTC),
        )
        data.orders[two.id] = replace(
            two,
            status=OrderStatus.DISPATCHED,
            confirmed_at=datetime(2026, 12, 4, 8, tzinfo=UTC),
        )
    insights = InsightService(repo, clock=commerce.clock)
    answer = ask(insights, owner, "revenue 2026-12-04", "ur")
    assert answer.numbers["fulfilled_revenue_paisa"] == two.total_paisa
    assert two.id in answer.citations and one.id not in answer.citations
    assert "آمدنی" in answer.answer
    assert ask(insights, owner, "best sellers 2026-12-04").intent == "best_sellers"
