from api.evaluation import Case, summarize


def test_duplicate_metrics_use_observed_rule_hits_not_generic_conflict_status() -> None:
    cases: list[Case] = [
        {
            "id": "duplicate",
            "expected": "CONFLICT",
            "actual": "CONFLICT",
            "passed": True,
            "seconds": 1.0,
            "duplicate_expected": True,
            "duplicate_detected": True,
        },
        {
            "id": "missed",
            "expected": "CONFLICT",
            "actual": "UNVERIFIED",
            "passed": False,
            "seconds": 1.0,
            "duplicate_expected": True,
            "duplicate_detected": False,
        },
        {
            "id": "amount-only",
            "expected": "CONFLICT",
            "actual": "CONFLICT",
            "passed": True,
            "seconds": 1.0,
            "duplicate_expected": False,
            "duplicate_detected": False,
        },
    ]
    result = summarize(cases)
    assert result["duplicate_precision"] == 1.0
    assert result["duplicate_recall"] == 0.5
    assert result["reconciliation_accuracy"] == 2 / 3
    assert summarize([])["duplicate_precision"] is None
