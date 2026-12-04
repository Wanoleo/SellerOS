"""Fenced, encrypted AI advisory work. Results never execute business mutations."""

import json
from collections.abc import Callable
from dataclasses import asdict, replace
from datetime import timedelta
from hashlib import sha256
from typing import Any, Protocol, cast, runtime_checkable

from api.ai_contracts import ReceiptExtraction
from api.domain.advisory import AdvisoryRequest, AdvisoryTask
from api.domain.jobs import Job, JobKind, JobOutcome
from api.domain.messages import validate_text
from api.domain.models import Actor, DomainError
from api.interfaces import Clock
from api.repo.base import Repository, UnitOfWork
from api.security.sealed_text import SealedTextVault
from api.services.commerce import CommerceService
from api.services.copilot import ask, question_period
from api.services.execution import current_fence
from api.services.insights import InsightService
from api.services.jobs import JobService, NeedsHumanJobError


class AdvisoryReader(Protocol):
    def merchant(self, text: str) -> dict[str, object]: ...
    def intent(self, text: str, language: str) -> str: ...
    def restock(
        self, facts: list[dict[str, str | int | bool]], language: str
    ) -> str: ...


@runtime_checkable
class ReceiptTextReader(Protocol):
    def receipt(self, text: str) -> ReceiptExtraction: ...


@runtime_checkable
class ToolReportReader(Protocol):
    def report(
        self,
        text: str,
        language: str,
        read_report: Callable[[str], dict[str, object]],
        trace: Callable[[str], None],
    ) -> dict[str, object]: ...


class AdvisoryService(CommerceService):
    def __init__(
        self,
        repo: Repository,
        jobs: JobService,
        vault: SealedTextVault,
        *,
        clock: Clock | None = None,
    ) -> None:
        super().__init__(repo, clock=clock)
        if jobs.repo is not repo:
            raise ValueError("Advisory jobs require the same repository")
        self.jobs, self.vault = jobs, vault

    def submit(
        self, actor: Actor, key: str, task: str, text: str, language: str
    ) -> dict[str, str]:
        self.require_human()
        validate_text(text)
        if (
            len(text) > 3000
            or task not in {"merchant_text", "receipt_text", "copilot", "restock"}
            or language not in {"en", "ur", "roman_ur"}
        ):
            raise DomainError(
                "invalid_advisory", "Bounded supported advisory required", 422
            )
        aid = sha256(
            f"advisory:{actor.seller_id}:{actor.uid}:{key}".encode()
        ).hexdigest()
        run = sha256(("advisory-job:" + aid).encode()).hexdigest()
        from api.llm.advisory import mask_merchant_text, redact_question

        minimized = (
            mask_merchant_text(text)
            if task in {"merchant_text", "receipt_text"}
            else redact_question(text)
        )
        source = json.dumps(
            {"text": minimized, "language": language}, ensure_ascii=False
        )

        def change(uow: UnitOfWork) -> Job:
            record = AdvisoryRequest(
                aid,
                actor.uid,
                cast(AdvisoryTask, task),
                self.vault.seal(actor.seller_id, aid, "advisory-input", source),
                self.clock.now(),
            )
            uow.put_advisory(record)
            job = self.jobs.stage_job(
                uow, actor, run, JobKind.BUSINESS_ADVISORY, aid, 1
            )
            self._audit(uow, actor, "advisory.requested", aid)
            return job

        self._mutate(
            actor,
            key,
            "advisory.submit",
            [actor.uid, task, sha256(source.encode()).hexdigest()],
            change,
        )
        return {"advisory_id": aid, "run_id": run}

    def get(self, actor: Actor, aid: str) -> AdvisoryRequest:
        def read(uow: UnitOfWork) -> AdvisoryRequest:
            record = uow.get_advisory(aid)
            if record is None or record.requester_uid != actor.uid:
                raise DomainError("not_found", "Advisory not found", 404)
            if self.clock.now() > record.ts + timedelta(days=1):
                raise DomainError(
                    "advisory_expired", "Advisory expired; request a fresh preview", 409
                )
            return record

        return self._read(actor, read)

    def result(self, actor: Actor, aid: str) -> dict[str, Any]:
        record = self.get(actor, aid)
        output = (
            json.loads(
                self.vault.open(
                    actor.seller_id, aid, "advisory-output", record.output_sealed
                )
            )
            if record.output_sealed
            else None
        )
        return {
            "advisory_id": aid,
            "task": record.task,
            "ready": output is not None,
            "result": output,
        }

    def complete(
        self, actor: Actor, key: str, aid: str, result: dict[str, object]
    ) -> Job:
        fence = current_fence.get()
        if fence is None:
            raise DomainError(
                "job_required", "Advisory completion requires its worker", 403
            )
        serialized = json.dumps(result, ensure_ascii=False, separators=(",", ":"))
        if len(serialized) > 4000:
            raise NeedsHumanJobError("advisory_fields_invalid")

        def change(uow: UnitOfWork) -> Job:
            job, record = uow.get_job(fence.job_id), uow.get_advisory(aid)
            if (
                job is None
                or job.kind != JobKind.BUSINESS_ADVISORY
                or job.target_id != aid
                or job.target_version != 1
                or record is None
                or record.requester_uid != actor.uid
                or job.requested_by != actor.uid
            ):
                raise DomainError("job_fenced", "Advisory binding changed", 409)
            updated = replace(
                record,
                version=2,
                output_sealed=self.vault.seal(
                    actor.seller_id, aid, "advisory-output", serialized
                ),
            )
            uow.put_advisory(updated)
            self._audit(uow, actor, "advisory.completed", aid)
            # Replay receipt contains only job metadata; private result ciphertext
            # must not survive in a second idempotency document after retention.
            return job

        return self._mutate(
            actor,
            key,
            "advisory.complete:" + aid,
            [sha256(serialized.encode()).hexdigest()],
            change,
        )

    def trace_tool(self, actor: Actor, aid: str, stage: str) -> None:
        if stage not in {"proposed", "completed", "denied", "finished"}:
            raise ValueError("Fixed tool stage required")
        fence = current_fence.get()
        if fence is None:
            raise DomainError("job_required", "Tool trace requires its worker", 403)

        def change(uow: UnitOfWork) -> None:
            job, record = uow.get_job(fence.job_id), uow.get_advisory(aid)
            if (
                job is None
                or job.kind != JobKind.BUSINESS_ADVISORY
                or job.target_id != aid
                or record is None
                or record.task != "copilot"
                or record.requester_uid != actor.uid
                or job.requested_by != actor.uid
            ):
                raise DomainError("job_fenced", "Tool binding changed", 409)
            self._audit(uow, actor, "copilot.tool_" + stage, aid)

        self._mutate(
            actor,
            f"tool-{fence.lease_token}-{stage}",
            "copilot.trace",
            [aid, stage],
            change,
        )


class AdvisoryHandler:
    def __init__(
        self, service: AdvisoryService, insights: InsightService, reader: AdvisoryReader
    ) -> None:
        if service.repo is not insights.repo:
            raise ValueError("Advisory facts require the same repository")
        self.service, self.insights, self.reader = service, insights, reader

    def execute(self, job: Job, actor: Actor, idempotency_key: str) -> JobOutcome:
        from api.llm.advisory import mask_merchant_text, redact_question

        if job.kind != JobKind.BUSINESS_ADVISORY or job.requested_by != actor.uid:
            raise DomainError("invalid_job", "Bound advisory required", 409)
        record = self.service.get(actor, job.target_id)
        if record.output_sealed is not None:
            return JobOutcome(result_ref=record.id)
        source = json.loads(
            self.service.vault.open(
                actor.seller_id, record.id, "advisory-input", record.input_sealed
            )
        )
        text, language = source["text"], source["language"]
        output: dict[str, object]
        if record.task == "merchant_text":
            output = self.reader.merchant(mask_merchant_text(text))
        elif record.task == "receipt_text":
            if not isinstance(self.reader, ReceiptTextReader):
                raise NeedsHumanJobError("receipt_fields_missing")
            extracted = self.reader.receipt(mask_merchant_text(text))
            if not isinstance(extracted, ReceiptExtraction):
                raise NeedsHumanJobError("receipt_fields_invalid")
            output = extracted.model_dump(mode="json")
            output.update(
                mode="customer_receipt_preview",
                requires_confirmation=True,
                merchant_record=False,
            )
        elif record.task == "copilot" and isinstance(self.reader, ToolReportReader):

            def read_report(intent: str) -> dict[str, object]:
                return self._report(actor, text, language, intent)

            output = self.reader.report(
                redact_question(text),
                language,
                read_report,
                lambda stage: self.service.trace_tool(actor, record.id, stage),
            )
        elif record.task == "copilot":
            intent = self.reader.intent(redact_question(text), language)
            output = self._report(actor, text, language, intent)
        else:
            facts = self.insights.inventory(actor)
            if len(facts) > 10:
                raise DomainError(
                    "report_limit", "Request a smaller restock report", 409
                )
            explanation = self.reader.restock(facts, language)
            output = {
                "items": facts,
                "explanation": explanation,
                "advisory_only": True,
                "citations": ["products:" + str(item["product_id"]) for item in facts],
            }
        self.service.complete(actor, idempotency_key, record.id, output)
        return JobOutcome(result_ref=record.id)

    def _report(
        self, actor: Actor, text: str, language: str, intent: str
    ) -> dict[str, object]:
        # A typed extraction selects one read-only report; never arbitrary tools.
        canonical = {
            "profit": "profit",
            "pending_payments": "pending",
            "restock": "restock",
            "held_orders": "held",
            "best_sellers": "best sellers",
            "revenue": "revenue",
            "summary": "summary",
        }.get(intent)
        if canonical is None:
            raise NeedsHumanJobError("advisory_fields_invalid")
        start, end = question_period(text, self.service.clock.now())
        if start and end:
            canonical += f" {start.isoformat()} {end.isoformat()}"
        return asdict(ask(self.insights, actor, canonical, language))
