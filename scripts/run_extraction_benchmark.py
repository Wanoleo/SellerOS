"""Operator-only synthetic live Gemini benchmark. Never run from normal tests/CI.
Requires explicit paid-call consent and existing provider credentials supplied by
its human operator. No key files, cloud resources or real-customer data are used.
"""

import argparse
import json
import sys
from dataclasses import asdict
from datetime import UTC, datetime
from hashlib import sha256
from pathlib import Path
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--allow-live", action="store_true", required=True)
    parser.add_argument("--project", required=True)
    parser.add_argument(
        "--model", choices=["gemini-3.5-flash-lite", "gemini-3.8-flash"], required=True
    )
    parser.add_argument(
        "--location", choices=["global", "asia-south1"], default="global"
    )
    parser.add_argument("--max-calls", type=int, choices=range(1, 33), required=True)
    args = parser.parse_args()
    # Provider credential discovery is intentionally after explicit operator flags.
    import google.auth

    from api.domain.jobs import Job, JobKind, JobOutcome, JobStatus
    from api.domain.models import Actor, Role
    from api.domain.sales import SalesState
    from api.extraction_eval import evaluate, suite_digest
    from api.llm.gateway import (
        GeminiGateway,
        GeminiReceiptExtractor,
        GeminiVoiceTranscriber,
        VertexTransport,
    )
    from api.llm.sales import GeminiSalesExtractor
    from api.repo.memory import MemoryRepository
    from api.services.jobs import JobService

    labels = json.loads(
        (ROOT / "eval/extraction_cases.json").read_text(encoding="utf-8")
    )
    if (
        labels.get("synthetic") is not True
        or not 1 <= len(labels.get("cases", [])) <= 100
    ):
        parser.error("Bounded explicitly synthetic corpus required")
    credentials, _ = google.auth.default(
        scopes=["https://www.googleapis.com/auth/cloud-platform"]
    )
    transport = VertexTransport(
        args.project, credentials, model=args.model, location=args.location
    )
    repo = MemoryRepository()
    repo.seed_member("synthetic-benchmark", "operator", Role.OWNER)
    actor = Actor("operator", "synthetic-benchmark", Role.OWNER)
    gateway = GeminiGateway(repo, transport, daily_calls=args.max_calls)
    jobs = JobService(repo)
    outputs = {}
    inputs = {
        case["id"]: {"kind": case["kind"], "input": case["input"]}
        for case in labels["cases"]
    }

    class Handler:
        def execute(self, job: Job, who: Actor, idempotency_key: str) -> JobOutcome:
            case = inputs[job.target_id]
            data = case["input"]
            if case["kind"] in {"receipt", "voice"}:
                asset = (ROOT / "eval" / data["asset"]).resolve()
                if not asset.is_relative_to((ROOT / "eval").resolve()):
                    raise ValueError("Asset escapes synthetic corpus")
                raw = asset.read_bytes()
                if (
                    len(raw) > 2_000_000
                    or sha256(raw).hexdigest() != data["asset_sha256"]
                ):
                    raise ValueError("Synthetic asset digest mismatch")
                if case["kind"] == "receipt":
                    value = GeminiReceiptExtractor(gateway).extract(raw)
                    output = value.model_dump(mode="json")
                    output["timestamp"] = value.timestamp.isoformat()
                else:
                    value = GeminiVoiceTranscriber(gateway).transcribe(raw)
                    output = {"text": value.text, "language": value.language}
            elif case["kind"] == "chat":
                output = (
                    GeminiSalesExtractor(gateway)
                    .extract(data["text"], data["catalog"], SalesState())
                    .model_dump(mode="json")
                )
            else:
                raise ValueError("Unsupported synthetic modality")
            outputs[job.target_id] = output
            return JobOutcome(JobStatus.SUCCEEDED)

    handler = Handler()
    for kind in [
        JobKind.EXTRACT_RECEIPT,
        JobKind.SALES_MESSAGE,
        JobKind.TRANSCRIBE_VOICE,
    ]:
        jobs.handlers[kind] = handler
    run_id = "synthetic-" + uuid4().hex
    try:
        for index, (cid, case) in enumerate(inputs.items()):
            if index >= args.max_calls:
                break
            kind = {
                "receipt": JobKind.EXTRACT_RECEIPT,
                "chat": JobKind.SALES_MESSAGE,
                "voice": JobKind.TRANSCRIBE_VOICE,
            }[case["kind"]]
            job = repo.run(
                actor.seller_id,
                lambda uow, index=index, kind=kind, cid=cid: jobs.stage_job(
                    uow, actor, "bench-" + str(index), kind, cid, 1
                ),
            )
            settled = jobs.run_once(actor, job.id, "benchmark")
            if settled is None or settled.status != JobStatus.SUCCEEDED:
                outputs[cid] = {}
        predictions = {
            "suite_sha256": suite_digest(labels),
            "mode": "live",
            "model": args.model,
            "run_id": run_id,
            "predictions": [
                {"id": cid, "output": value} for cid, value in outputs.items()
            ],
        }
        private = ROOT / ".local"
        private.mkdir(exist_ok=True)
        (private / "extraction-live.json").write_text(
            json.dumps(predictions, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        audit = []
        cursor = None
        for _ in range(10):
            page = repo.run(
                actor.seller_id, lambda uow, cursor=cursor: uow.list_audit(100, cursor)
            )
            audit.extend(page)
            if len(page) < 100:
                break
            cursor = page[-1].id
        else:
            raise RuntimeError("Benchmark audit export exceeded its bounded limit")
        (private / "extraction-live-audit.json").write_text(
            json.dumps([asdict(event) for event in audit], default=str, indent=2)
            + "\n",
            encoding="utf-8",
        )
        report = evaluate(labels, predictions)
        report["operator_run_at"] = datetime.now(UTC).isoformat()
        (ROOT / "evidence/AI_EXTRACTION_RESULTS.json").write_text(
            json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        print(
            json.dumps(
                {
                    key: report.get(key)
                    for key in [
                        "complete",
                        "measured_model_accuracy",
                        "evaluated_cases",
                        "total_cases",
                        "exact_cases",
                    ]
                }
            )
        )
        return 0 if report["complete"] else 1
    finally:
        transport.close()


if __name__ == "__main__":
    raise SystemExit(main())
