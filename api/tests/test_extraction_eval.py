from pathlib import Path

import pytest

from api.extraction_eval import evaluate, suite_digest, validate_assets, word_errors


def test_asset_tampering_and_path_escape_are_rejected(tmp_path: Path) -> None:
    from api.build_extraction_corpus import build

    labels = build(tmp_path)
    validate_assets(labels, tmp_path)
    labels["cases"][0]["input"]["asset"] = "../outside.png"
    with pytest.raises(ValueError, match="inside"):
        validate_assets(labels, tmp_path)
    labels = build(tmp_path)
    path = tmp_path / labels["cases"][0]["input"]["asset"]
    path.write_bytes(b"changed input")
    with pytest.raises(ValueError, match="digest"):
        validate_assets(labels, tmp_path)


def test_voice_distance_bounds_and_insert_delete_cases() -> None:
    assert word_errors("two boxes", "two boxes please") == (1, 2)
    assert word_errors("two boxes", "boxes") == (1, 2)
    with pytest.raises(ValueError):
        word_errors("word " * 1000, "word")


def test_corpus_has_real_image_inputs_and_stable_labels(tmp_path: Path) -> None:
    from hashlib import sha256

    from api.build_extraction_corpus import build

    labels = build(tmp_path)
    assert len(labels["cases"]) == 32
    receipts = [case for case in labels["cases"] if case["kind"] == "receipt"]
    assert len(receipts) == 20
    for case in receipts:
        data = (tmp_path / case["input"]["asset"]).read_bytes()
        assert data.startswith(b"\x89PNG")
        assert sha256(data).hexdigest() == case["input"]["asset_sha256"]
    assert suite_digest(build(tmp_path)) == suite_digest(labels)


def cases() -> dict[str, object]:
    return {
        "synthetic": True,
        "cases": [
            {
                "id": "chat-en",
                "kind": "chat",
                "expected": {
                    "items": [{"product_id": "box", "quantity": 2}],
                    "payment_mode": "PREPAID",
                },
            },
            {
                "id": "receipt",
                "kind": "receipt",
                "expected": {
                    "amount_paisa": 150000,
                    "reference": "SYNTH-1",
                    "advisory_signals": ["visual_inconsistency"],
                },
            },
            {
                "id": "voice",
                "kind": "voice",
                "expected": {"text": "two boxes please", "language": "en"},
            },
        ],
    }


def predictions(
    labels: dict[str, object], values: list[dict[str, object]]
) -> dict[str, object]:
    return {
        "suite_sha256": suite_digest(labels),
        "mode": "fake",
        "model": "synthetic-fixture",
        "run_id": "test-run",
        "predictions": values,
    }


def test_missing_predictions_never_count_as_correct_or_measured() -> None:
    labels = cases()
    report = evaluate(labels, predictions(labels, []))
    assert report["complete"] is False and report["missing"] == [
        "chat-en",
        "receipt",
        "voice",
    ]
    assert report["measured_model_accuracy"] is False
    assert report["by_kind"]["receipt"]["exact_accuracy"] is None


def test_wrong_values_and_tamper_miss_are_scored_without_financial_actions() -> None:
    labels = cases()
    report = evaluate(
        labels,
        predictions(
            labels,
            [
                {
                    "id": "chat-en",
                    "output": {
                        "items": [{"product_id": "box", "quantity": True}],
                        "payment_mode": "PREPAID",
                    },
                },
                {
                    "id": "receipt",
                    "output": {
                        "amount_paisa": 150001,
                        "reference": "SYNTH-1",
                        "advisory_signals": [],
                    },
                },
                {"id": "voice", "output": {"text": "two box please", "language": "en"}},
            ],
        ),
    )
    assert report["complete"] is True and report["exact_cases"] == 0
    assert report["tamper"]["false_negative"] == 1
    assert report["voice"]["word_error_rate"] == pytest.approx(1 / 3)
    assert report["measured_model_accuracy"] is False
    assert "two box please" not in str(report)


def test_live_complete_predictions_and_false_positive_are_reported_honestly() -> None:
    labels: dict[str, object] = {
        "synthetic": True,
        "cases": [
            {
                "id": "clean",
                "kind": "receipt",
                "expected": {"reference": "SYNTH-2", "advisory_signals": []},
            },
        ],
    }
    data = predictions(
        labels,
        [
            {
                "id": "clean",
                "output": {
                    "reference": "SYNTH-2",
                    "advisory_signals": ["metadata_anomaly"],
                },
            }
        ],
    )
    data["mode"] = "live"
    report = evaluate(labels, data)
    assert report["measured_model_accuracy"] is True
    assert report["tamper"]["false_positive"] == 1
    assert report["tamper"]["precision"] == 0
    assert report["tamper"]["recall"] is None


@pytest.mark.parametrize("mutation", ["digest", "duplicate", "unknown", "empty"])
def test_invalid_or_wrong_corpus_predictions_are_rejected(mutation: str) -> None:
    labels = cases()
    data = predictions(labels, [])
    if mutation == "digest":
        data["suite_sha256"] = "different"
    elif mutation == "duplicate":
        data["predictions"] = [
            {"id": "voice", "output": {}},
            {"id": "voice", "output": {}},
        ]
    elif mutation == "unknown":
        data["predictions"] = [{"id": "unknown", "output": {}}]
    else:
        labels["cases"] = []
    with pytest.raises(ValueError):
        evaluate(labels, data)
