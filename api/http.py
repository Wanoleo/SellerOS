from dataclasses import asdict
from typing import Annotated, Literal, NoReturn

from fastapi import APIRouter, Body, Depends, Header, Query, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StrictInt,
    StrictStr,
    model_validator,
)

from api.domain.models import Actor, DomainError, Product, identifier
from api.schemas import (
    ApprovalView,
    AuditPage,
    ConversationPage,
    ConversationView,
    EvidenceView,
    GraphView,
    JobStatusView,
    MessagePage,
    OrderPage,
    OrderView,
    ProductPage,
    ProductView,
    ReservationSettingsView,
    RunAccepted,
    StatementImportView,
)
from api.security.auth import TokenVerifier
from api.security.limits import ApiLimits
from api.services.commerce import CommerceService
from api.services.evidence import EvidenceService
from api.services.graph import GraphService
from api.services.jobs import JobService
from api.services.messages import MessageService

router = APIRouter(prefix="/sellers/{sid}")
bearer = HTTPBearer(auto_error=False)


def graph_service(request: Request) -> GraphService:
    result: GraphService | None = request.app.state.graph
    if result is None:
        raise DomainError("graph_unavailable", "Graph storage is not configured", 503)
    return result


class ProductCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=200)
    price_paisa: StrictInt = Field(ge=0, le=9_007_199_254_740_991)
    floor_price_paisa: StrictInt = Field(ge=0, le=9_007_199_254_740_991)
    stock: StrictInt = Field(ge=0, le=9_007_199_254_740_991)
    low_stock_threshold: StrictInt = Field(default=3, ge=0, le=9_007_199_254_740_991)
    unit_cost_paisa: StrictInt | None = Field(
        default=None, ge=0, le=9_007_199_254_740_991
    )
    photo_evidence_ids: list[StrictStr] = Field(default_factory=list, max_length=8)
    variant_of: StrictStr | None = Field(default=None, max_length=128)
    variant_attributes: dict[StrictStr, StrictStr] = Field(
        default_factory=dict, max_length=8
    )

    @model_validator(mode="after")
    def validate_prices(self) -> ProductCreate:
        if not self.name.strip() or self.floor_price_paisa > self.price_paisa:
            raise ValueError("Invalid product")
        return self


class VersionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expected_version: StrictInt = Field(ge=1)


class OrderConversationRequest(VersionRequest):
    conversation_id: StrictStr = Field(min_length=1, max_length=128)
    confirmed: StrictBool

    @model_validator(mode="after")
    def require_confirmation(self) -> OrderConversationRequest:
        if self.confirmed is not True:
            raise ValueError("Human confirmation required")
        return self


class ProductUpdateRequest(ProductCreate):
    expected_version: StrictInt = Field(ge=1)
    archived: StrictBool


class CsvImportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    source: Literal["csv"]
    csv_text: str = Field(min_length=1, max_length=262144)


class PaymentOverrideRequest(VersionRequest):
    reason: str = Field(min_length=1, max_length=1000)

    @model_validator(mode="after")
    def validate_reason(self) -> PaymentOverrideRequest:
        if not self.reason.strip():
            raise ValueError("A reason is required")
        return self


class ReservationSettingsRequest(VersionRequest):
    reservation_ttl_seconds: StrictInt | None = Field(ge=60, le=604800)


class TextMessageRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["text"]
    text: StrictStr = Field(min_length=1, max_length=4000)
    client_message_id: StrictStr = Field(min_length=1, max_length=128)


class ImageMessageRequest(VersionRequest):
    type: Literal["image"]
    evidence_id: StrictStr = Field(min_length=1, max_length=128)
    order_id: StrictStr = Field(min_length=1, max_length=128)
    client_message_id: StrictStr = Field(min_length=1, max_length=128)


class VoiceMessageRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["voice"]
    voice_id: StrictStr = Field(min_length=1, max_length=128)
    client_message_id: StrictStr = Field(min_length=1, max_length=128)


class ProductPhotoRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["product_photo"]
    evidence_id: StrictStr = Field(min_length=1, max_length=128)
    client_message_id: StrictStr = Field(min_length=1, max_length=128)


def service(request: Request) -> CommerceService:
    result: CommerceService | None = request.app.state.commerce
    if result is None:
        raise DomainError(
            "service_unavailable", "Backend persistence is not configured", 503
        )
    return result


def job_service(request: Request) -> JobService:
    jobs: JobService | None = request.app.state.jobs
    if jobs is None:
        raise DomainError("jobs_unavailable", "Background jobs are not configured", 503)
    return jobs


def message_service(request: Request) -> MessageService:
    messages: MessageService | None = request.app.state.messages
    if messages is None:
        raise DomainError(
            "messages_unavailable", "Message ingestion is not configured", 503
        )
    return messages


def evidence_service(request: Request) -> EvidenceService:
    evidence: EvidenceService | None = request.app.state.evidence
    if evidence is None:
        raise DomainError(
            "evidence_unavailable", "Private evidence storage is not configured", 503
        )
    return evidence


def actor(
    sid: str,
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> Actor:
    if credentials is None:
        raise DomainError("unauthorized", "Bearer authentication required", 401)
    token = credentials.credentials
    if not token or len(token) > 8192:
        raise DomainError("unauthorized", "Invalid authentication token", 401)
    verifier: TokenVerifier | None = request.app.state.token_verifier
    if verifier is None:
        raise DomainError("auth_unavailable", "Authentication service unavailable", 503)
    uid = verifier.verify(token)
    identifier(sid)
    backend = service(request)
    role = backend.repo.member_role(sid, uid)
    if role is None:
        raise DomainError("not_found", "Seller not found", 404)
    who = Actor(uid, sid, role)
    limits: ApiLimits | None = request.app.state.api_limits
    if limits is None:
        raise DomainError("quota_unavailable", "Request quota is not configured", 503)
    limits.consume(
        who,
        write=request.scope.get("method", "GET") not in ("GET", "HEAD", "OPTIONS"),
        upload=request.scope.get("method") == "POST"
        and getattr(request.scope.get("route"), "path", None)
        in {
            "/sellers/{sid}/evidence",
            "/sellers/{sid}/conversations/{cid}/voice",
            "/sellers/{sid}/copilot/voice",
        },
    )
    return who


def idempotency_key(value: Annotated[str, Header(alias="Idempotency-Key")]) -> str:
    return identifier(value)


@router.post("/products", status_code=201, response_model=ProductView)
def create_product(
    payload: ProductCreate,
    who: Annotated[Actor, Depends(actor)],
    backend: Annotated[CommerceService, Depends(service)],
    key: Annotated[str, Depends(idempotency_key)],
) -> dict[str, object]:
    return product_response(backend.create_product(who, key, **payload.model_dump()))


def product_response(product: Product) -> dict[str, object]:
    available = product.stock - product.reserved
    return asdict(product) | {
        "variant_attributes": dict(product.variant_attributes),
        "available_stock": available,
        "low_stock": not product.archived and available <= product.low_stock_threshold,
    }


@router.get("/products/{pid}", response_model=ProductView)
def get_product(
    pid: str,
    who: Annotated[Actor, Depends(actor)],
    backend: Annotated[CommerceService, Depends(service)],
) -> dict[str, object]:
    return product_response(backend.get_product(who, pid))


@router.put("/products/{pid}", response_model=ProductView)
def update_product(
    pid: str,
    payload: ProductUpdateRequest,
    who: Annotated[Actor, Depends(actor)],
    backend: Annotated[CommerceService, Depends(service)],
    key: Annotated[str, Depends(idempotency_key)],
) -> dict[str, object]:
    return product_response(
        backend.update_product(who, key, pid, **payload.model_dump())
    )


@router.delete("/products/{pid}", response_model=ProductView)
def archive_product(
    pid: str,
    payload: VersionRequest,
    who: Annotated[Actor, Depends(actor)],
    backend: Annotated[CommerceService, Depends(service)],
    key: Annotated[str, Depends(idempotency_key)],
) -> dict[str, object]:
    return product_response(
        backend.archive_product(who, key, pid, payload.expected_version)
    )


@router.get("/settings", response_model=ReservationSettingsView)
def get_reservation_settings(
    who: Annotated[Actor, Depends(actor)],
    backend: Annotated[CommerceService, Depends(service)],
) -> dict[str, object]:
    return asdict(backend.get_reservation_settings(who))


@router.post("/settings", response_model=ReservationSettingsView)
def set_reservation_settings(
    payload: ReservationSettingsRequest,
    who: Annotated[Actor, Depends(actor)],
    backend: Annotated[CommerceService, Depends(service)],
    key: Annotated[str, Depends(idempotency_key)],
) -> dict[str, object]:
    return asdict(
        backend.set_reservation_ttl(
            who, key, payload.expected_version, payload.reservation_ttl_seconds
        )
    )


@router.get("/products", response_model=ProductPage)
def list_products(
    who: Annotated[Actor, Depends(actor)],
    backend: Annotated[CommerceService, Depends(service)],
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    cursor: str | None = None,
) -> dict[str, object]:
    products = backend.list_products(who, limit=limit, cursor=cursor)
    return {
        "items": [product_response(p) for p in products],
        "next_cursor": products[-1].id if len(products) == limit else None,
    }


@router.get("/orders/{oid}", response_model=OrderView)
def get_order(
    oid: str,
    who: Annotated[Actor, Depends(actor)],
    backend: Annotated[CommerceService, Depends(service)],
) -> dict[str, object]:
    order = backend.get_order(who, oid)
    return asdict(order) | {"total_paisa": order.total_paisa}


@router.post("/orders/{oid}/link-conversation", response_model=OrderView)
def link_order_conversation(
    oid: str,
    payload: OrderConversationRequest,
    who: Annotated[Actor, Depends(actor)],
    backend: Annotated[CommerceService, Depends(service)],
    key: Annotated[str, Depends(idempotency_key)],
) -> dict[str, object]:
    order = backend.link_order_conversation(
        who, key, oid, payload.expected_version, payload.conversation_id
    )
    return asdict(order) | {"total_paisa": order.total_paisa}


@router.post("/orders/{oid}/approve-dispatch", response_model=ApprovalView)
def approve_dispatch(
    oid: str,
    payload: VersionRequest,
    who: Annotated[Actor, Depends(actor)],
    backend: Annotated[CommerceService, Depends(service)],
    key: Annotated[str, Depends(idempotency_key)],
) -> dict[str, object]:
    approved = backend.approve_dispatch(who, key, oid, payload.expected_version)
    return asdict(backend.get_dispatch_approval(who, oid, approved.version))


@router.get("/orders", response_model=OrderPage)
def list_orders(
    who: Annotated[Actor, Depends(actor)],
    backend: Annotated[CommerceService, Depends(service)],
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    cursor: str | None = None,
) -> dict[str, object]:
    orders = backend.list_orders(who, limit=limit, cursor=cursor)
    return {
        "items": [
            asdict(order) | {"total_paisa": order.total_paisa} for order in orders
        ],
        "next_cursor": orders[-1].id if len(orders) == limit else None,
    }


@router.post(
    "/orders/{oid}/override-payment", status_code=202, response_model=RunAccepted
)
def override_payment(
    oid: str,
    payload: PaymentOverrideRequest,
    who: Annotated[Actor, Depends(actor)],
    jobs: Annotated[JobService, Depends(job_service)],
    key: Annotated[str, Depends(idempotency_key)],
) -> dict[str, str]:
    job = jobs.request_payment_override(
        who, key, oid, payload.expected_version, payload.reason
    )
    return {"run_id": job.id}


@router.get("/audit", response_model=AuditPage)
def list_audit(
    who: Annotated[Actor, Depends(actor)],
    backend: Annotated[CommerceService, Depends(service)],
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    cursor: str | None = None,
    action: str | None = None,
    actor_id: str | None = None,
    target_id: str | None = None,
) -> dict[str, object]:
    events = backend.list_audit(
        who,
        limit=limit,
        cursor=cursor,
        action=action,
        actor_id=actor_id,
        target_id=target_id,
    )
    return {
        "items": [asdict(event) for event in events],
        "next_cursor": events[-1].id if len(events) == limit else None,
    }


@router.post("/statements/import", status_code=201, response_model=StatementImportView)
def import_statement_csv(
    payload: CsvImportRequest,
    who: Annotated[Actor, Depends(actor)],
    backend: Annotated[CommerceService, Depends(service)],
    key: Annotated[str, Depends(idempotency_key)],
) -> dict[str, object]:
    return asdict(backend.import_statement_csv(who, key, payload.csv_text))


@router.post("/claims/{cid}/reinvestigate", status_code=202, response_model=RunAccepted)
def reinvestigate_claim(
    cid: str,
    payload: VersionRequest,
    who: Annotated[Actor, Depends(actor)],
    jobs: Annotated[JobService, Depends(job_service)],
    key: Annotated[str, Depends(idempotency_key)],
) -> dict[str, str]:
    job = jobs.enqueue_reinvestigation(who, key, cid, payload.expected_version)
    return {"run_id": job.id}


@router.post(
    "/conversations/{cid}/messages", status_code=202, response_model=RunAccepted
)
def ingest_message(
    cid: str,
    payload: Annotated[
        TextMessageRequest
        | ImageMessageRequest
        | VoiceMessageRequest
        | ProductPhotoRequest,
        Field(discriminator="type"),
    ],
    who: Annotated[Actor, Depends(actor)],
    messages: Annotated[MessageService, Depends(message_service)],
    key: Annotated[str, Depends(idempotency_key)],
) -> dict[str, str]:
    if isinstance(payload, ProductPhotoRequest):
        job = messages.ingest_product_photo(
            who, key, cid, payload.client_message_id, payload.evidence_id
        )
    elif isinstance(payload, VoiceMessageRequest):
        job = messages.ingest_voice(
            who, key, cid, payload.client_message_id, payload.voice_id
        )
    elif isinstance(payload, ImageMessageRequest):
        job = messages.ingest_image(
            who,
            key,
            cid,
            payload.client_message_id,
            payload.order_id,
            payload.evidence_id,
            payload.expected_version,
        )
    else:
        from api.adapters.channel import InboundChannel

        channel: InboundChannel = messages
        job = channel.ingest_text(
            who, key, cid, payload.client_message_id, payload.text
        )
    return {"run_id": job.id}


@router.get("/conversations", response_model=ConversationPage)
def list_conversations(
    who: Annotated[Actor, Depends(actor)],
    messages: Annotated[MessageService, Depends(message_service)],
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    cursor: str | None = None,
) -> dict[str, object]:
    items = messages.list_conversations(who, limit=limit, cursor=cursor)
    return {
        "items": [asdict(item) for item in items],
        "next_cursor": items[-1].id if len(items) == limit else None,
    }


class SimulatedConversationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    customer_id: StrictStr = Field(min_length=1, max_length=128)


@router.post("/conversations", status_code=201, response_model=ConversationView)
def open_conversation(
    payload: SimulatedConversationRequest,
    who: Annotated[Actor, Depends(actor)],
    messages: Annotated[MessageService, Depends(message_service)],
    key: Annotated[str, Depends(idempotency_key)],
) -> dict[str, object]:
    from hashlib import sha256

    messages._read(
        who,
        lambda u: (
            u.get_customer(identifier(payload.customer_id)) or _missing_customer()
        ),
    )
    cid = sha256((who.seller_id + ":" + key).encode()).hexdigest()
    return asdict(
        messages.open_simulated_conversation(who, key, cid, payload.customer_id)
    )


def _missing_customer() -> NoReturn:
    raise DomainError("not_found", "Seller customer not found", 404)


@router.get("/conversations/{cid}", response_model=ConversationView)
def get_conversation(
    cid: str,
    who: Annotated[Actor, Depends(actor)],
    messages: Annotated[MessageService, Depends(message_service)],
) -> dict[str, object]:
    return asdict(messages.get_conversation(who, cid))


class TakeoverRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expected_version: StrictInt = Field(ge=1)
    enabled: StrictBool
    reason: StrictStr = Field(min_length=1, max_length=4000)


class HumanReplyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expected_version: StrictInt = Field(ge=1)
    text: StrictStr = Field(min_length=1, max_length=4000)
    confirmed: StrictBool


@router.post("/conversations/{cid}/takeover", response_model=ConversationView)
def change_takeover(
    cid: str,
    payload: TakeoverRequest,
    who: Annotated[Actor, Depends(actor)],
    messages: Annotated[MessageService, Depends(message_service)],
    key: Annotated[str, Depends(idempotency_key)],
) -> dict[str, object]:
    return asdict(
        messages.set_takeover(
            who, key, cid, payload.expected_version, payload.enabled, payload.reason
        )
    )


@router.post("/conversations/{cid}/reply", response_model=ConversationView)
def human_reply(
    cid: str,
    payload: HumanReplyRequest,
    who: Annotated[Actor, Depends(actor)],
    messages: Annotated[MessageService, Depends(message_service)],
    key: Annotated[str, Depends(idempotency_key)],
) -> dict[str, object]:
    if not payload.confirmed:
        raise DomainError(
            "confirmation_required", "Confirm the simulated seller reply", 422
        )
    return asdict(
        messages.reply_as_human(who, key, cid, payload.expected_version, payload.text)
    )


@router.get("/conversations/{cid}/messages", response_model=MessagePage)
def list_messages(
    cid: str,
    who: Annotated[Actor, Depends(actor)],
    messages: Annotated[MessageService, Depends(message_service)],
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    cursor: str | None = None,
) -> dict[str, object]:
    items = messages.list_messages(who, cid, limit=limit, cursor=cursor)
    return {
        "items": [asdict(item) for item in items],
        "next_cursor": items[-1].id if len(items) == limit else None,
    }


@router.get("/jobs/{job_id}", response_model=JobStatusView)
def get_job_status(
    job_id: str,
    who: Annotated[Actor, Depends(actor)],
    jobs: Annotated[JobService, Depends(job_service)],
) -> dict[str, object]:
    job = jobs.get_job(who, job_id)
    # Whitelist public fields: never serialize lease tokens or worker identities.
    return {
        "run_id": job.id,
        "version": job.version,
        "kind": job.kind,
        "status": job.status,
        "accepted_at": job.accepted_at,
        "deadline": job.deadline,
        "finished_at": job.finished_at,
        "attempts": job.attempts,
        "error_code": job.error_code,
        "result_ref": job.result_ref,
    }


@router.post(
    "/evidence",
    status_code=201,
    response_model=EvidenceView,
    openapi_extra={
        "requestBody": {
            "content": {
                mime: {"schema": {"type": "string", "format": "binary"}}
                for mime in ("image/jpeg", "image/webp")
            }
        }
    },
)
def upload_evidence(
    payload: Annotated[bytes, Body(media_type="image/png")],
    content_type: Annotated[str, Header(alias="Content-Type")],
    who: Annotated[Actor, Depends(actor)],
    evidence: Annotated[EvidenceService, Depends(evidence_service)],
    key: Annotated[str, Depends(idempotency_key)],
) -> dict[str, object]:
    result = asdict(evidence.upload(who, key, payload, content_type))
    result.pop("file_ref")
    return result


@router.get("/evidence/{eid}", response_model=EvidenceView)
def get_evidence(
    eid: str,
    who: Annotated[Actor, Depends(actor)],
    evidence: Annotated[EvidenceService, Depends(evidence_service)],
) -> dict[str, object]:
    result = asdict(evidence.get_evidence(who, eid))
    result.pop("file_ref")
    return result


@router.get(
    "/evidence/{eid}/content",
    response_class=Response,
    responses={
        200: {
            "content": {"image/png": {"schema": {"type": "string", "format": "binary"}}}
        }
    },
)
def get_evidence_content(
    eid: str,
    who: Annotated[Actor, Depends(actor)],
    evidence: Annotated[EvidenceService, Depends(evidence_service)],
) -> Response:
    return Response(
        evidence.get_content(who, eid),
        media_type="image/png",
        headers={"Content-Disposition": 'inline; filename="receipt.png"'},
    )


@router.get("/graph", response_model=GraphView)
def get_evidence_graph(
    who: Annotated[Actor, Depends(actor)],
    graph: Annotated[GraphService, Depends(graph_service)],
    order_id: Annotated[str | None, Query(min_length=1, max_length=128)] = None,
    txn_id: Annotated[str | None, Query(min_length=1, max_length=128)] = None,
) -> dict[str, object]:
    snapshot = graph.get_graph(who, order_id=order_id, txn_id=txn_id)
    return {
        "order_id": snapshot["order_id"],
        "reference_fingerprint": snapshot["reference_fingerprint"],
        "nodes": [
            {**asdict(node), "data": snapshot["details"][node.id]}
            for node in snapshot["nodes"]
        ],
        "edges": [asdict(edge) for edge in snapshot["edges"]],
        "states": snapshot["states"],
        "explanations": snapshot["explanations"],
        "backfill_required": snapshot["backfill_required"],
    }
