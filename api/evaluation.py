"""Sixty labeled synthetic backend cases; does not claim AI extraction accuracy."""

import json
from dataclasses import replace
from datetime import timedelta
from pathlib import Path
from time import perf_counter
from typing import TypedDict

from api.demo import FIXTURE_KEY, TIME
from api.domain.models import Actor, PaymentMode, PaymentStatus, Role
from api.domain.payments import ClaimInput
from api.repo.memory import MemoryRepository
from api.services.payments import PaymentService
from api.services.reconciliation import RuleReconciler

LABELS = {
    "legitimate": PaymentStatus.VERIFIED,
    "duplicate": PaymentStatus.CONFLICT,
    "amount_mismatch": PaymentStatus.CONFLICT,
    "altered_receipt": PaymentStatus.CONFLICT,
    "missing_record": PaymentStatus.UNVERIFIED,
    "ambiguous_sender": PaymentStatus.CONFLICT,
}


class Case(TypedDict):
    id: str
    expected: str
    actual: str
    passed: bool
    seconds: float
    duplicate_expected: bool
    duplicate_detected: bool


def evaluate_case(family: str, index: int) -> tuple[PaymentStatus, float, bool]:
    repo = MemoryRepository()
    sid = f"synthetic-{family}-{index}"
    repo.seed_member(sid, "owner", Role.OWNER)
    actor = Actor("owner", sid, Role.OWNER)
    service = PaymentService(
        repo, reference_key=FIXTURE_KEY, reconciler=RuleReconciler()
    )
    amount = 500000 + index * 100
    product = service.create_product(actor, "p", "Synthetic Box", amount, amount, 3)
    if family != "missing_record":
        service.import_statement_csv(
            actor,
            "csv",
            "txn_id,amount,timestamp,sender_last4\n"
            f"TXN-A1,{amount // 100},2026-12-01T07:00:00Z,1234\n",
        )
    order = service.confirm_order(
        actor, "o", "customer", [(product.id, 1)], PaymentMode.PREPAID
    )
    data = ClaimInput(
        "TXN-A1", amount, TIME + timedelta(seconds=index), "receipt", "a" * 64, "1234"
    )
    if family in {"amount_mismatch", "altered_receipt"}:
        data = replace(
            data, amount_paisa=amount - 100, advisory_hold=family == "altered_receipt"
        )
    if family in {"duplicate", "ambiguous_sender"}:
        other = service.confirm_order(
            actor, "o2", "customer-2", [(product.id, 1)], PaymentMode.PREPAID
        )
        if family == "duplicate":
            data = replace(data, sender_last4=None)
        service.record_claim(
            actor,
            "c2",
            other.id,
            other.version,
            replace(data, evidence_sha256="b" * 64)
            if family == "ambiguous_sender"
            else data,
        )
    claim = service.record_claim(actor, "c", order.id, order.version, data)
    started = perf_counter()
    outcome = service.reconcile_claim(actor, "r", claim.id, claim.version)
    elapsed = perf_counter() - started
    findings = repo.run(sid, lambda uow: uow.investigations_for_claim(claim.id))
    duplicate_detected = any({"R4", "R8"}.intersection(f.rule_codes) for f in findings)
    return outcome.payment_status, elapsed, duplicate_detected


def summarize(cases: list[Case]) -> dict[str, int | float | None]:
    tp = sum(
        case["duplicate_expected"] and case["duplicate_detected"] for case in cases
    )
    fp = sum(
        not case["duplicate_expected"] and case["duplicate_detected"] for case in cases
    )
    fn = sum(
        case["duplicate_expected"] and not case["duplicate_detected"] for case in cases
    )
    return {
        "duplicate_true_positive": tp,
        "duplicate_false_positive": fp,
        "duplicate_false_negative": fn,
        "duplicate_true_negative": len(cases) - tp - fp - fn,
        "duplicate_precision": tp / (tp + fp) if tp + fp else None,
        "duplicate_recall": tp / (tp + fn) if tp + fn else None,
        "reconciliation_accuracy": sum(case["passed"] for case in cases) / len(cases)
        if cases
        else None,
    }


def main() -> int:
    cases: list[Case] = []
    for family, expected in LABELS.items():
        for index in range(10):
            actual, elapsed, duplicate_detected = evaluate_case(family, index)
            cases.append(
                {
                    "id": f"{family}-{index}",
                    "expected": expected.value,
                    "actual": actual.value,
                    "passed": actual == expected,
                    "seconds": elapsed,
                    "duplicate_expected": family in {"duplicate", "ambiguous_sender"},
                    "duplicate_detected": duplicate_detected,
                }
            )
    incorrect = sum(
        case["actual"] == "VERIFIED" and case["expected"] != "VERIFIED"
        for case in cases
    )
    result = {
        "synthetic": True,
        "scope": "backend rules and ledger only; AI extraction and live integrations excluded",
        "cases": cases,
        "total": len(cases),
        "passed": sum(case["passed"] for case in cases),
        "incorrect_verifications": incorrect,
        "mean_seconds": sum(float(case["seconds"]) for case in cases) / len(cases),
        **summarize(cases),
        "incorrect_verification_rate_per_case": incorrect / len(cases),
    }
    target = (
        Path(__file__).resolve().parents[1] / "evidence" / "BACKEND_EVAL_RESULTS.json"
    )
    target.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    metrics = summarize(cases)
    target.with_name("EVAL_RESULTS.md").write_text(
        "# Synthetic backend evaluation\n\n"
        "Scope: deterministic rules and allocation ledger using memory storage. "
        "This does not measure Gemini extraction, real-world fraud, HTTP load, "
        "device behavior or dispatch approval safety.\n\n"
        "| Metric | Observed value |\n|---|---:|\n"
        f"| Cases passing | {result['passed']} / {len(cases)} |\n"
        f"| Incorrect verifications | {incorrect} |\n"
        f"| Incorrect verification rate per case | {incorrect / len(cases)} |\n"
        + "".join(f"| {key} | {value} |\n" for key, value in metrics.items())
        + f"| Mean backend reconciliation seconds | {result['mean_seconds']} |\n\n"
        "Duplicate detection is counted from observed R4/R8 findings, not inferred "
        "from all conflict statuses. Six families contain ten synthetic cases each. "
        "Undefined ratios are null. Full cases: BACKEND_EVAL_RESULTS.json.\n\n"
        "Actual receipt/chat/voice/address/price extraction and tamper accuracy "
        "remain unmeasured; see AI_EXTRACTION_RESULTS.json. No pilot or real-model "
        "performance is claimed.\n",
        encoding="utf-8",
    )
    print(json.dumps({key: value for key, value in result.items() if key != "cases"}))
    return 0 if result["passed"] == len(cases) and incorrect == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
