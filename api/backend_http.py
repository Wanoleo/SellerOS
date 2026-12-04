"""Typed backend workflows shared by the dashboard and trusted agent adapters."""

from dataclasses import asdict
from datetime import date, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StrictInt,
    field_validator,
)

from api.domain.backend import BusinessSettings, ClarificationDraft, StatementProposal
from api.domain.models import Actor, DomainError, PaymentMode
from api.domain.payments import ClaimInput, PaymentClaim
from api.http import (
    actor,
    evidence_service,
    get_job_status,
    idempotency_key,
    job_service,
    message_service,
    service,
)
from api.receipt_observations import ReceiptObservations
from api.schemas import OrderView, StatementImportView
from api.security.sealed_text import SealedTextVault
from api.services.commerce import CommerceService
from api.services.copilot import CopilotAnswer, ask
from api.services.customers import CustomerService, CustomerView
from api.services.evidence import EvidenceService
from api.services.insights import PKT, InsightService, Metrics
from api.services.jobs import JobService
from api.services.merchant_text import MerchantTextPreview, preview_merchant_text
from api.services.messages import MessageService
from api.services.operations import OperationsService
from api.services.payments import PaymentService
from api.services.simulator import ScenarioLaunch, launch
from api.services.statement_csv import ParsedRow, parse_time

router = APIRouter(prefix="/sellers/{sid}")
Who = Annotated[Actor, Depends(actor)]
Key = Annotated[str, Depends(idempotency_key)]


class ReceiptObservationReview(BaseModel):
    submission_id: str
    order_id: str
    fields: ReceiptObservations
    advisory_only: Literal[True] = True


@router.get(
    "/evidence/{eid}/observations", response_model=list[ReceiptObservationReview]
)
def receipt_observations(
    eid: str,
    request: Request,
    who: Who,
    evidence: Annotated[EvidenceService, Depends(evidence_service)],
) -> list[ReceiptObservationReview]:
    evidence.get_evidence(who, eid)
    vault: SealedTextVault | None = request.app.state.receipt_observation_vault
    if vault is None:
        raise DomainError(
            "observations_unavailable",
            "Encrypted receipt review is not configured",
            503,
        )
    submissions = evidence._read(who, lambda uow: uow.submissions_for_evidence(eid))
    result = []
    for submission in submissions:
        if submission.observations_sealed is not None:
            text = vault.open(
                who.seller_id,
                submission.id,
                "receipt-observations",
                submission.observations_sealed,
            )
            result.append(
                ReceiptObservationReview(
                    submission_id=submission.id,
                    order_id=submission.order_id,
                    fields=ReceiptObservations.model_validate_json(text),
                )
            )
    return result


def operations(request: Request) -> OperationsService:
    result: OperationsService | None = request.app.state.operations
    if result is None:
        raise DomainError(
            "service_unavailable", "Backend persistence is not configured", 503
        )
    return result


def insights(request: Request) -> InsightService:
    result: InsightService | None = request.app.state.insights
    if result is None:
        raise DomainError(
            "service_unavailable", "Backend persistence is not configured", 503
        )
    return result


def payments(request: Request) -> PaymentService:
    result = request.app.state.commerce
    if not isinstance(result, PaymentService):
        raise DomainError(
            "payments_unavailable", "Payment processing is not configured", 503
        )
    return result


Ops = Annotated[OperationsService, Depends(operations)]
BI = Annotated[InsightService, Depends(insights)]
Payments = Annotated[PaymentService, Depends(payments)]
Backend = Annotated[CommerceService, Depends(service)]
Limit = Annotated[int, Query(ge=1, le=100)]


class StrictRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CopilotRequest(StrictRequest):
    question: str = Field(min_length=1, max_length=4000)
    language: Literal["en", "ur", "roman_ur"] | None = None


class MerchantTextRequest(StrictRequest):
    text: str = Field(min_length=1, max_length=4000)


@router.post("/statements/preview-text", response_model=MerchantTextPreview)
def preview_statement_text(
    payload: MerchantTextRequest, who: Who, backend: Ops
) -> MerchantTextPreview:
    # Recheck membership through the repository; preview creates no ledger rows.
    backend.get_settings(who)
    return preview_merchant_text(payload.text)


class Version(StrictRequest):
    expected_version: StrictInt = Field(ge=1)


class CustomerRequest(StrictRequest):
    expected_version: StrictInt = Field(ge=0)
    name: str = Field(min_length=1, max_length=120)
    phone: str = Field(default="", max_length=40)
    address: str = Field(default="", max_length=500)
    preferences: str = Field(default="", max_length=1000)
    language: Literal["en", "ur", "roman_ur"] = "en"


def customer_service(request: Request) -> CustomerService:
    result: CustomerService | None = request.app.state.customers
    if result is None:
        raise DomainError(
            "customers_unavailable", "Encrypted customer storage is not configured", 503
        )
    return result


Customers = Annotated[CustomerService, Depends(customer_service)]


class ReceiptRequest(Version):
    evidence_id: str = Field(min_length=1, max_length=128)


class SettingsRequest(Version):
    language: Literal["en", "ur", "roman_ur"] = "en"
    match_window_seconds: StrictInt = Field(default=86400, ge=60, le=86400)
    max_discount_bps: StrictInt = Field(default=0, ge=0, le=10000)
    phash_distance: StrictInt = Field(default=4, ge=0, le=8)
    restock_days: StrictInt = Field(default=7, ge=1, le=30)
    dispatch_approval_role: Literal["owner_or_staff", "owner_only"] = "owner_or_staff"
    outbound_approval_role: Literal["owner_or_staff", "owner_only"] = "owner_or_staff"


class OrderLine(StrictRequest):
    product_id: str = Field(min_length=1, max_length=128)
    quantity: StrictInt = Field(ge=1, le=10000)


class OrderRequest(StrictRequest):
    customer_id: str = Field(min_length=1, max_length=128)
    items: list[OrderLine] = Field(min_length=1, max_length=100)
    payment_mode: PaymentMode
    confirmed: Literal[True]
    conversation_id: str | None = Field(default=None, max_length=128)
    discount_bps: StrictInt = Field(default=0, ge=0, le=10000)

    @field_validator("confirmed", mode="before")
    @classmethod
    def explicit_confirmation(cls, value: object) -> object:
        if value is not True:
            raise ValueError("Explicit boolean confirmation is required")
        return value


class ClaimRequest(Version):
    reference: str = Field(min_length=1, max_length=128)
    amount_paisa: StrictInt = Field(ge=1, le=9_007_199_254_740_991)
    timestamp: datetime
    evidence_id: str = Field(min_length=1, max_length=128)
    sender_last4: str | None = Field(default=None, pattern=r"^[0-9]{4}$")


class ClaimReviewRequest(Version):
    expected_order_version: StrictInt = Field(ge=1)
    reference: str = Field(min_length=1, max_length=128)
    amount_paisa: StrictInt = Field(ge=1, le=9_007_199_254_740_991)
    timestamp: datetime
    sender_last4: str | None = Field(default=None, pattern=r"^[0-9]{4}$")
    reason: str = Field(min_length=1, max_length=1000)
    confirmed: StrictBool

    @field_validator("confirmed")
    @classmethod
    def require_confirmation(cls, value: bool) -> bool:
        if value is not True:
            raise ValueError("Explicit human confirmation is required")
        return value


@router.post("/claims/{cid}/review", status_code=201, response_model=PaymentClaim)
def review_claim(
    cid: str, payload: ClaimReviewRequest, who: Who, backend: Payments, key: Key
) -> PaymentClaim:
    return backend.review_claim(
        who,
        key,
        cid,
        expected_version=payload.expected_version,
        expected_order_version=payload.expected_order_version,
        reason=payload.reason,
        reference=payload.reference,
        amount_paisa=payload.amount_paisa,
        timestamp=parse_time(payload.timestamp.isoformat()),
        sender_last4=payload.sender_last4,
    )


class SmsRow(StrictRequest):
    reference: str = Field(min_length=1, max_length=128)
    amount_paisa: StrictInt = Field(ge=1, le=9_007_199_254_740_991)
    timestamp: datetime
    sender_last4: str | None = Field(default=None, pattern=r"^[0-9]{4}$")


class SmsProposal(StrictRequest):
    source: Literal["sms"]
    rows: list[SmsRow] = Field(min_length=1, max_length=10)


@router.get("/settings/business", response_model=BusinessSettings)
def get_business_settings(who: Who, backend: Ops) -> BusinessSettings:
    return backend.get_settings(who)


@router.put("/settings/business", response_model=BusinessSettings)
def update_business_settings(
    payload: SettingsRequest, who: Who, backend: Ops, key: Key
) -> BusinessSettings:
    return backend.update_settings(
        who,
        key,
        payload.expected_version,
        BusinessSettings(**payload.model_dump(exclude={"expected_version"})),
        provided_fields=frozenset(payload.model_fields_set - {"expected_version"}),
    )


@router.post("/orders", status_code=201, response_model=OrderView)
def create_order(
    payload: OrderRequest, who: Who, backend: Backend, key: Key
) -> dict[str, object]:
    backend.require_human()
    order = backend.confirm_order(
        who,
        key,
        payload.customer_id,
        [(line.product_id, line.quantity) for line in payload.items],
        payload.payment_mode,
        conversation_id=payload.conversation_id,
        discount_bps=payload.discount_bps,
    )
    return {**asdict(order), "total_paisa": order.total_paisa}


@router.post("/orders/{oid}/cancel", response_model=OrderView)
def cancel_order(
    oid: str, payload: Version, who: Who, backend: Backend, key: Key
) -> dict[str, object]:
    order = backend.cancel_order(who, key, oid, payload.expected_version)
    return {**asdict(order), "total_paisa": order.total_paisa}


@router.post("/orders/{oid}/dispatch", response_model=OrderView)
def dispatch_order(
    oid: str, payload: Version, who: Who, backend: Backend, key: Key
) -> dict[str, object]:
    order = backend.dispatch_simulated(who, key, oid, payload.expected_version)
    return {**asdict(order), "total_paisa": order.total_paisa}


@router.post("/orders/{oid}/deliver", response_model=OrderView)
def deliver_order(
    oid: str, payload: Version, who: Who, backend: Ops, key: Key
) -> dict[str, object]:
    order = backend.mark_delivered(who, key, oid, payload.expected_version)
    return {**asdict(order), "total_paisa": order.total_paisa}


@router.get("/orders/{oid}/shipment")
def get_shipment(oid: str, who: Who, backend: Ops) -> dict[str, str | bool]:
    return backend.get_shipment(who, oid)


@router.post("/orders/{oid}/claims", status_code=201, response_model=PaymentClaim)
def submit_claim(
    oid: str, payload: ClaimRequest, who: Who, backend: Payments, key: Key
) -> PaymentClaim:
    receipt = backend._read(who, lambda uow: uow.get_evidence(payload.evidence_id))
    if receipt is None:
        raise DomainError("not_found", "Receipt not found", 404)
    data = ClaimInput(
        payload.reference,
        payload.amount_paisa,
        parse_time(payload.timestamp.isoformat()),
        receipt.id,
        receipt.sha256,
        payload.sender_last4,
        sender_source="human",
    )
    return backend.record_claim(
        who, key, oid, payload.expected_version, data, require_stored_evidence=True
    )


@router.get("/claims", response_model=list[PaymentClaim])
def list_claims(
    who: Who, backend: Ops, limit: Limit = 50, cursor: str | None = None
) -> list[PaymentClaim]:
    return backend.list_claims(who, limit, cursor)


@router.get("/statements", response_model=list[StatementImportView])
def list_statements(
    who: Who, backend: Ops, limit: Limit = 50, cursor: str | None = None
) -> list[dict[str, object]]:
    return [asdict(record) for record in backend.list_imports(who, limit, cursor)]


@router.post("/statements/proposals", status_code=201, response_model=StatementProposal)
def propose_statement(
    payload: SmsProposal, who: Who, backend: Ops, key: Key
) -> StatementProposal:
    return backend.propose_statement(
        who,
        key,
        tuple(
            ParsedRow(
                row.reference,
                row.amount_paisa,
                parse_time(row.timestamp.isoformat()),
                row.sender_last4,
            )
            for row in payload.rows
        ),
    )


@router.get("/statements/{iid}")
def get_statement(iid: str, who: Who, backend: Ops) -> dict[str, object]:
    return asdict(backend.get_import(who, iid))


@router.post("/statements/{iid}/confirm", response_model=StatementImportView)
def confirm_statement(
    iid: str, payload: Version, who: Who, backend: Ops, key: Key
) -> dict[str, object]:
    return asdict(backend.confirm_statement(who, key, iid, payload.expected_version))


@router.get("/drafts", response_model=list[ClarificationDraft])
def list_drafts(
    who: Who, backend: Ops, limit: Limit = 50, cursor: str | None = None
) -> list[ClarificationDraft]:
    return backend.list_drafts(who, limit, cursor)


@router.post("/drafts/{did}/approve", response_model=ClarificationDraft)
def approve_draft(
    did: str, payload: Version, who: Who, backend: Ops, key: Key
) -> ClarificationDraft:
    return backend.approve_draft(who, key, did, payload.expected_version)


@router.get("/summary/daily", response_model=Metrics)
def daily_summary(who: Who, backend: BI, day: date | None = None) -> Metrics:
    return backend.metrics(who, day or backend.clock.now().astimezone(PKT).date())


@router.get("/metrics", response_model=Metrics)
def metrics(who: Who, backend: BI) -> Metrics:
    return backend.metrics(who)


@router.get("/inventory/recommendations")
def inventory_recommendations(
    who: Who, backend: BI
) -> list[dict[str, str | int | bool]]:
    return backend.inventory(who)


@router.get("/customers/{customer_id}/orders", response_model=list[OrderView])
def customer_orders(customer_id: str, who: Who, backend: BI) -> list[dict[str, object]]:
    return [
        {**asdict(order), "total_paisa": order.total_paisa}
        for order in backend.customer_history(who, customer_id)
    ]


@router.get("/claims/{cid}", response_model=PaymentClaim)
def get_claim(cid: str, who: Who, backend: Payments) -> PaymentClaim:
    from api.domain.models import identifier

    claim = backend._read(who, lambda uow: uow.get_claim(identifier(cid)))
    if claim is None:
        raise DomainError("not_found", "Payment claim not found", 404)
    return claim


@router.get("/claims/{cid}/findings")
def claim_findings(cid: str, who: Who, backend: Payments) -> list[dict[str, object]]:
    claim = get_claim(cid, who, backend)
    return backend._read(
        who,
        lambda uow: [
            asdict(record) for record in uow.investigations_for_claim(claim.id)
        ],
    )


@router.post("/jobs/{jid}/cancel")
def cancel_job(
    jid: str,
    payload: Version,
    who: Who,
    key: Key,
    jobs: Annotated[JobService, Depends(job_service)],
) -> dict[str, object]:
    jobs.cancel_job(who, key, jid, payload.expected_version)
    return get_job_status(jid, who, jobs)


@router.post("/simulator/scenarios/{name}", response_model=ScenarioLaunch)
def launch_scenario(
    name: str,
    who: Who,
    key: Key,
    messages: Annotated[MessageService, Depends(message_service)],
) -> ScenarioLaunch:
    return launch(messages, who, key, name)


@router.post("/copilot/ask", response_model=CopilotAnswer)
def copilot_ask(payload: CopilotRequest, who: Who, backend: BI) -> CopilotAnswer:
    return ask(backend, who, payload.question, payload.language)


@router.post("/orders/{oid}/receipts", status_code=202)
def submit_receipt(
    oid: str, payload: ReceiptRequest, request: Request, who: Who, key: Key
) -> dict[str, str]:
    from api.services.intake import IntakeService

    intake: IntakeService | None = request.app.state.intake
    if intake is None:
        raise DomainError(
            "intake_unavailable", "Private receipt intake is not configured", 503
        )
    job = intake.submit(who, key, oid, payload.evidence_id, payload.expected_version)
    return {"run_id": job.id}


@router.get("/evidence/{eid}/url")
def evidence_read_url(eid: str, request: Request, who: Who) -> dict[str, str | int]:
    from api.security.evidence_cloud import CloudEvidenceStorage

    evidence: EvidenceService | None = request.app.state.evidence
    if evidence is None or not isinstance(evidence.storage, CloudEvidenceStorage):
        raise DomainError(
            "signing_unavailable", "Private URL signing is not configured", 503
        )
    record = evidence.get_evidence(who, eid)
    if record.status != "ready":
        raise DomainError("evidence_pending", "Receipt upload is not ready", 409)
    url = evidence.storage.signed_url(who.seller_id, record.id)
    evidence.authorize(who)
    return {"url": url, "expires_in_seconds": 300}


@router.get("/customers", response_model=list[CustomerView])
def list_customers(
    who: Who, backend: Customers, limit: Limit = 50, cursor: str | None = None
) -> list[CustomerView]:
    return backend.list(who, limit, cursor)


@router.post("/orders/{oid}/graph/backfill", response_model=OrderView)
def backfill_order_graph(
    oid: str, payload: Version, request: Request, who: Who, key: Key
) -> dict[str, object]:
    from api.services.graph import GraphService

    graph: GraphService | None = request.app.state.graph
    if graph is None:
        raise DomainError("graph_unavailable", "Graph storage is not configured", 503)
    order = graph.backfill_order(who, key, oid, payload.expected_version)
    return {**asdict(order), "total_paisa": order.total_paisa}


@router.get("/customers/{cid}", response_model=CustomerView)
def get_customer(cid: str, who: Who, backend: Customers) -> CustomerView:
    return backend.get(who, cid)


@router.put("/customers/{cid}", response_model=CustomerView)
def upsert_customer(
    cid: str, payload: CustomerRequest, who: Who, backend: Customers, key: Key
) -> CustomerView:
    backend.require_human()
    record = backend.upsert(who, key, cid, **payload.model_dump())
    return backend.view(who, record)


class ConnectedDemoRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    nonce: str = Field(pattern=r"^[a-f0-9]{32}$")
    scenario: Literal["golden", "v1", "v2", "v3", "v4", "v5"]
    as_of: datetime = Field(strict=False)
    confirmed: Literal[True]

    @field_validator("confirmed", mode="before")
    @classmethod
    def confirm_setup(cls, value: object) -> object:
        if value is not True:
            raise ValueError("Explicit synthetic setup confirmation required")
        return value


@router.post("/simulator/prepare", response_model=dict[str, object])
def prepare_connected_demo(
    payload: ConnectedDemoRequest,
    request: Request,
    who: Who,
    key: Key,
    backend: Annotated[CommerceService, Depends(service)],
    messages: Annotated[MessageService, Depends(message_service)],
) -> dict[str, object]:
    from api.services.connected_demo import prepare

    customers: CustomerService | None = request.app.state.customers
    if customers is None:
        raise DomainError(
            "customer_key_required",
            "Encrypted synthetic customer storage is required",
            503,
        )
    return prepare(
        backend,
        messages,
        customers,
        who,
        payload.nonce,
        payload.scenario,
        payload.as_of,
        request_key=key,
    )
