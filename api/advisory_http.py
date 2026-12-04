"""Reviewed read-only AI requests. Admission chooses the task, never the prompt."""

from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field

from api.ai_contracts import ReceiptExtraction
from api.domain.models import Actor, DomainError
from api.http import actor, idempotency_key
from api.services.advisory import AdvisoryService
from api.services.copilot import CopilotAnswer

router = APIRouter(prefix="/sellers/{sid}")
Who = Annotated[Actor, Depends(actor)]
Key = Annotated[str, Depends(idempotency_key)]


def advisory_service(request: Request) -> AdvisoryService:
    service: AdvisoryService | None = request.app.state.advisory
    if service is None:
        raise DomainError(
            "advisory_unavailable", "Encrypted advisory storage is not configured", 503
        )
    return service


Advisories = Annotated[AdvisoryService, Depends(advisory_service)]


class AdvisoryText(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    text: str = Field(min_length=1, max_length=3000)
    language: Literal["en", "ur", "roman_ur"] = "en"


class AdvisoryLanguage(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    language: Literal["en", "ur", "roman_ur"] = "en"


class AdvisoryAccepted(BaseModel):
    advisory_id: str
    run_id: str


class MerchantAdvisoryRow(BaseModel):
    reference: str | None
    amount_paisa: int | None
    timestamp: str | None
    sender_last4: str | None
    confidence_bps: int = Field(ge=0, le=10000)


class MerchantAdvisoryResult(BaseModel):
    rows: list[MerchantAdvisoryRow]
    warnings: list[str]
    requires_confirmation: Literal[True]
    mode: Literal["ai_preview"] = "ai_preview"


class RestockAdvisoryResult(BaseModel):
    items: list[dict[str, str | int | bool]]
    explanation: str
    advisory_only: Literal[True]
    citations: list[str]
    mode: Literal["ai_explanation"] = "ai_explanation"


class ReceiptTextResult(ReceiptExtraction):
    mode: Literal["customer_receipt_preview"] = "customer_receipt_preview"
    requires_confirmation: Literal[True]
    merchant_record: Literal[False]


class AdvisoryResult(BaseModel):
    advisory_id: str
    task: Literal["merchant_text", "receipt_text", "copilot", "restock"]
    ready: bool
    result: (
        MerchantAdvisoryResult
        | CopilotAnswer
        | RestockAdvisoryResult
        | ReceiptTextResult
        | None
    )


@router.post("/claims/extract-text", status_code=202, response_model=AdvisoryAccepted)
def extract_receipt_text(
    payload: AdvisoryText, who: Who, key: Key, service: Advisories
) -> dict[str, str]:
    return service.submit(who, key, "receipt_text", payload.text, payload.language)


@router.post(
    "/statements/extract-text", status_code=202, response_model=AdvisoryAccepted
)
def extract_text(
    payload: AdvisoryText, who: Who, key: Key, service: Advisories
) -> dict[str, str]:
    return service.submit(who, key, "merchant_text", payload.text, payload.language)


@router.post("/copilot/ask-ai", status_code=202, response_model=AdvisoryAccepted)
def ask_ai(
    payload: AdvisoryText, who: Who, key: Key, service: Advisories
) -> dict[str, str]:
    return service.submit(who, key, "copilot", payload.text, payload.language)


@router.post("/inventory/explain", status_code=202, response_model=AdvisoryAccepted)
def explain_restock(
    payload: AdvisoryLanguage, who: Who, key: Key, service: Advisories
) -> dict[str, str]:
    return service.submit(
        who,
        key,
        "restock",
        "Explain computed restock recommendations",
        payload.language,
    )


@router.get("/advisories/{aid}", response_model=AdvisoryResult)
def result(aid: str, who: Who, service: Advisories) -> dict[str, Any]:
    return service.result(who, aid)
