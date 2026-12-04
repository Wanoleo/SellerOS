"""Score labeled synthetic extraction outputs offline; never calls a model or API."""

import argparse
import json
from hashlib import sha256
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
KINDS = {"chat", "receipt", "voice"}
TAMPER_SIGNALS = {"visual_inconsistency", "metadata_anomaly"}


def suite_digest(labels: dict[str, Any]) -> str:
    return sha256(
        json.dumps(labels, sort_keys=True, ensure_ascii=False).encode()
    ).hexdigest()


def exact(expected: Any, actual: Any) -> bool:
    # bool is an int subclass, but never a valid quantity or money observation.
    if type(expected) is not type(actual):
        return False
    if isinstance(expected, dict):
        return expected.keys() == actual.keys() and all(
            exact(value, actual[key]) for key, value in expected.items()
        )
    if isinstance(expected, list):
        return len(expected) == len(actual) and all(
            exact(left, right) for left, right in zip(expected, actual, strict=True)
        )
    return bool(expected == actual)


def word_errors(reference: str, hypothesis: str) -> tuple[int, int]:
    if max(len(reference), len(hypothesis)) > 4000:
        raise ValueError("Voice transcripts must stay within 4000 characters")
    left, right = reference.casefold().split(), hypothesis.casefold().split()
    previous = list(range(len(right) + 1))
    for i, word in enumerate(left, 1):
        current = [i]
        for j, candidate in enumerate(right, 1):
            current.append(
                min(
                    current[-1] + 1,
                    previous[j] + 1,
                    previous[j - 1] + (word != candidate),
                )
            )
        previous = current
    return previous[-1], len(left)


def indexed(rows: Any) -> dict[str, dict[str, Any]]:
    if not isinstance(rows, list) or len(rows) > 1000:
        raise ValueError("A bounded case list is required")
    result = {}
    for row in rows:
        if (
            not isinstance(row, dict)
            or not isinstance(row.get("id"), str)
            or not row["id"]
            or row["id"] in result
        ):
            raise ValueError("Unique nonempty case IDs are required")
        result[row["id"]] = row
    return result


def validate_assets(labels: dict[str, Any], directory: Path) -> None:
    directory = directory.resolve()
    for case in indexed(labels.get("cases")).values():
        source = case.get("input", {})
        if not isinstance(source, dict) or "asset" not in source:
            continue
        if not isinstance(source["asset"], str):
            raise TypeError("Asset path must be a string")
        path = (directory / source["asset"]).resolve()
        if not path.is_relative_to(directory) or not path.is_file():
            raise ValueError("Corpus asset must exist inside the corpus directory")
        if path.stat().st_size > 8_388_608:
            raise ValueError("Corpus asset exceeds size limit")
        if sha256(path.read_bytes()).hexdigest() != source.get("asset_sha256"):
            raise ValueError("Corpus asset digest mismatch")


def evaluate(labels: dict[str, Any], predictions: dict[str, Any]) -> dict[str, Any]:
    if labels.get("synthetic") is not True:
        raise ValueError("Only explicitly synthetic evaluation data is supported")
    cases = indexed(labels.get("cases"))
    if not cases:
        raise ValueError("Empty corpus cannot establish accuracy")
    if predictions.get("suite_sha256") != suite_digest(labels):
        raise ValueError("Predictions must bind to the exact labeled corpus digest")
    if predictions.get("mode") not in {"fake", "recorded", "live"} or any(
        not isinstance(predictions.get(key), str) or not predictions[key].strip()
        for key in ("model", "run_id")
    ):
        raise ValueError("Model, run ID and explicit prediction provenance required")
    outputs = indexed(predictions.get("predictions"))
    if outputs.keys() - cases.keys():
        raise ValueError("Predictions contain unknown case IDs")
    by_kind: dict[str, Any] = {}
    details = []
    tamper = {
        "true_positive": 0,
        "false_positive": 0,
        "false_negative": 0,
        "true_negative": 0,
    }
    edits, words = 0, 0
    for cid, case in cases.items():
        kind, expected = case.get("kind"), case.get("expected")
        if kind not in KINDS or not isinstance(expected, dict) or not expected:
            raise ValueError("Typed cases with nonempty expected fields required")
        stats = by_kind.setdefault(
            kind, {"total": 0, "evaluated": 0, "exact": 0, "fields": {}}
        )
        stats["total"] += 1
        if cid not in outputs:
            details.append({"id": cid, "kind": kind, "status": "missing"})
            continue
        actual = outputs[cid].get("output")
        if not isinstance(actual, dict):
            raise TypeError(
                "Prediction output must be an object; use empty object for extraction failure"
            )
        stats["evaluated"] += 1
        matching = []
        for key, value in expected.items():
            score = stats["fields"].setdefault(key, {"correct": 0, "evaluated": 0})
            score["evaluated"] += 1
            correct = key in actual and exact(value, actual[key])
            score["correct"] += int(correct)
            matching.append(correct)
        passed = all(matching)
        stats["exact"] += int(passed)
        details.append(
            {"id": cid, "kind": kind, "status": "exact" if passed else "mismatch"}
        )
        if kind == "receipt" and "advisory_signals" in expected:
            truth = bool(TAMPER_SIGNALS.intersection(expected["advisory_signals"]))
            raw_signals = actual.get("advisory_signals", [])
            found = isinstance(raw_signals, list) and any(
                isinstance(s, str) and s in TAMPER_SIGNALS for s in raw_signals
            )
            key = (
                "true_positive"
                if truth and found
                else "false_negative"
                if truth
                else "false_positive"
                if found
                else "true_negative"
            )
            tamper[key] += 1
        if kind == "voice" and isinstance(expected.get("text"), str):
            text = actual.get("text", "")
            distance, count = word_errors(
                expected["text"], text if isinstance(text, str) else ""
            )
            edits += distance
            words += count
    for stats in by_kind.values():
        stats["exact_accuracy"] = (
            stats["exact"] / stats["evaluated"] if stats["evaluated"] else None
        )
        for score in stats["fields"].values():
            score["accuracy"] = score["correct"] / score["evaluated"]
    tp, fp, fn = (
        tamper["true_positive"],
        tamper["false_positive"],
        tamper["false_negative"],
    )
    missing = sorted(cases.keys() - outputs.keys())
    return {
        "synthetic": True,
        "scope": "extraction outputs only; no payment approval or real-world fraud claim",
        "suite_sha256": suite_digest(labels),
        "prediction_mode": predictions["mode"],
        "provenance": "operator-declared; model execution is not authenticated by this offline scorer",
        "model": predictions["model"],
        "run_id": predictions["run_id"],
        "complete": not missing,
        "measured_model_accuracy": not missing
        and predictions["mode"] in {"live", "recorded"},
        "total_cases": len(cases),
        "evaluated_cases": len(outputs),
        "exact_cases": sum(stats["exact"] for stats in by_kind.values()),
        "missing": missing,
        "by_kind": by_kind,
        "cases": details,
        "tamper": {
            **tamper,
            "precision": tp / (tp + fp) if tp + fp else None,
            "recall": tp / (tp + fn) if tp + fn else None,
        },
        "voice": {
            "word_errors": edits,
            "reference_words": words,
            "word_error_rate": edits / words if words else None,
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--labels", type=Path, required=True)
    parser.add_argument("--predictions", type=Path, required=True)
    parser.add_argument(
        "--output", type=Path, default=ROOT / "evidence" / "AI_EXTRACTION_RESULTS.json"
    )
    args = parser.parse_args()

    def read(path: Path) -> dict[str, Any]:
        if path.stat().st_size > 2_000_000:
            raise ValueError("Evaluation input exceeds size limit")
        value = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(value, dict):
            raise TypeError("Evaluation document must be an object")
        return value

    labels = read(args.labels)
    validate_assets(labels, args.labels.parent)
    report = evaluate(labels, read(args.predictions))
    target = args.output.resolve()
    if not target.is_relative_to(ROOT / "evidence") or target.suffix != ".json":
        raise ValueError("Report must be a JSON file inside workspace evidence")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(
        json.dumps(
            {
                "complete": report["complete"],
                "measured_model_accuracy": report["measured_model_accuracy"],
                "cases": report["total_cases"],
                "evaluated": report["evaluated_cases"],
            }
        )
    )
    return 0 if report["complete"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
