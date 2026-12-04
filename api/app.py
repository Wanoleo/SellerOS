import json
import logging
from typing import Any
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from api.activity_http import router as activity_router
from api.advisory_http import router as advisory_router
from api.backend_http import router as backend_router
from api.domain.models import DomainError
from api.http import router
from api.membership_http import router as membership_router
from api.privacy_http import router as privacy_router
from api.repo.memory import MemoryRepository
from api.repo.privacy_store import (
    ErasureStore,
    FirestoreErasureStore,
    MemoryErasureStore,
)
from api.schemas import ErrorView
from api.security.admission import AdmissionMiddleware
from api.security.auth import TokenVerifier
from api.security.context import request_id as audit_request_id
from api.security.customer_vault import CustomerVault
from api.security.emulator import is_loopback_client
from api.security.limits import ApiLimits, SlidingWindowLimiter
from api.security.sealed_text import SealedTextVault
from api.security.streams import StreamLimits
from api.services.advisory import AdvisoryService
from api.services.commerce import CommerceService
from api.services.customers import CustomerService
from api.services.evidence import EvidenceService
from api.services.graph import GraphService
from api.services.insights import InsightService
from api.services.intake import IntakeService
from api.services.jobs import JobService
from api.services.messages import MessageService
from api.services.operations import OperationsService
from api.services.privacy import PrivacyService
from api.services.voice import VoiceService
from api.settings import Settings
from api.voice_http import router as voice_router

logger = logging.getLogger("selleros.requests")


def error_response(
    request: Request, status: int, code: str, message: str
) -> JSONResponse:
    return JSONResponse(
        status_code=status,
        content={
            "code": code,
            "message": message,
            "request_id": request.state.request_id,
            "details": {},
        },
    )


def create_app(
    settings: Settings | None = None,
    *,
    commerce: CommerceService | None = None,
    token_verifier: TokenVerifier | None = None,
    jobs: JobService | None = None,
    evidence: EvidenceService | None = None,
    customer_vault: CustomerVault | None = None,
) -> FastAPI:
    config = settings or Settings()
    if jobs is not None and (commerce is None or jobs.repo is not commerce.repo):
        raise ValueError("Job and commerce services must share the same repository")
    if evidence is not None and (
        commerce is None or evidence.repo is not commerce.repo
    ):
        raise ValueError(
            "Evidence and commerce services must share the same repository"
        )
    app = FastAPI(
        title="SellerOS API",
        version="0.1.0",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        responses={
            status: {"model": ErrorView}
            for status in (400, 401, 403, 404, 408, 409, 413, 422, 429, 500, 503)
        },
    )
    app.state.settings = config
    app.state.privacy = None
    app.state.privacy_limits = SlidingWindowLimiter(limit=20, max_keys=2048)
    if (
        commerce is not None
        and commerce.reference_key is not None
        and evidence is not None
    ):
        eraser: ErasureStore | None = None
        if isinstance(commerce.repo, MemoryRepository):
            eraser = MemoryErasureStore(commerce.repo)
        else:
            from api.repo.firestore import FirestoreRepository

            if isinstance(commerce.repo, FirestoreRepository):
                eraser = FirestoreErasureStore(commerce.repo)
        if eraser is not None:
            app.state.privacy = PrivacyService(
                commerce.repo,
                evidence.storage,
                eraser,
                commerce.reference_key,
                customer_vault,
                enabled=config.privacy_erasure_enabled
                or (config.app_env in {"local", "test"} and config.demo_enabled),
            )
            app.state.privacy.clock = commerce.clock
    app.state.customers = (
        CustomerService(
            commerce.repo, customer_vault, commerce.reference_key, commerce.clock
        )
        if commerce is not None and customer_vault is not None
        else None
    )
    app.state.stream_limits = StreamLimits()
    app.state.commerce = commerce
    app.state.token_verifier = token_verifier
    app.state.jobs = jobs
    app.state.advisory = (
        AdvisoryService(
            commerce.repo,
            jobs,
            SealedTextVault(customer_vault.fernet),
            clock=commerce.clock,
        )
        if commerce is not None and jobs is not None and customer_vault is not None
        else None
    )
    app.state.evidence = evidence
    app.state.voice = (
        VoiceService(
            commerce.repo,
            evidence.storage,
            commerce.clock,
            question_vault=SealedTextVault(customer_vault.fernet)
            if customer_vault is not None
            else None,
        )
        if commerce is not None and evidence is not None
        else None
    )
    app.state.receipt_observation_vault = (
        SealedTextVault(customer_vault.fernet) if customer_vault is not None else None
    )
    app.state.intake = (
        IntakeService(jobs) if jobs is not None and evidence is not None else None
    )
    app.state.operations = (
        OperationsService(
            commerce.repo,
            clock=commerce.clock,
            ids=commerce.ids,
            demo_enabled=config.demo_enabled,
            simulation_sellers=frozenset({config.workflow_simulator_seller_id})
            if config.workflow_simulator_seller_id
            else frozenset(),
            reference_key=commerce.reference_key,
        )
        if commerce is not None
        else None
    )
    if commerce is not None:
        app.state.operations.statement_scheduler = commerce.statement_scheduler
    app.state.insights = (
        InsightService(commerce.repo, clock=commerce.clock)
        if commerce is not None
        else None
    )
    app.state.graph = (
        GraphService(
            commerce.repo,
            clock=commerce.clock,
            ids=commerce.ids,
            reference_key=commerce.reference_key,
        )
        if commerce is not None
        else None
    )
    app.state.messages = (
        MessageService(
            commerce.repo,
            jobs,
            clock=commerce.clock,
            ids=commerce.ids,
            demo_enabled=config.demo_enabled or config.chat_simulator_enabled,
            allowed_seller=config.chat_simulator_seller_id,
            intake=app.state.intake,
            text_vault=SealedTextVault(customer_vault.fernet)
            if customer_vault is not None
            else None,
        )
        if commerce is not None and jobs is not None
        else None
    )
    app.state.require_loopback = False
    app.state.api_limits = ApiLimits(commerce.repo) if commerce is not None else None
    app.include_router(router)
    app.include_router(advisory_router)
    app.include_router(backend_router)
    app.include_router(activity_router)
    app.include_router(privacy_router)
    app.include_router(membership_router)
    app.include_router(voice_router)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=config.allowed_origins,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=[
            "Authorization",
            "Content-Type",
            "Idempotency-Key",
            "Last-Event-ID",
        ],
        expose_headers=["X-Request-ID", "Retry-After"],
        allow_credentials=False,
    )
    # Admission also covers preflight; rejected requests retain allowlisted CORS.
    app.add_middleware(
        AdmissionMiddleware, allowed_origins=tuple(config.allowed_origins)
    )

    @app.middleware("http")
    async def request_context(request: Request, call_next: Any) -> Any:
        # Generate IDs server-side; do not trust arbitrary customer headers.
        request.state.request_id = uuid4().hex
        context = audit_request_id.set(request.state.request_id)
        try:
            if app.state.require_loopback and not is_loopback_client(
                request.client.host if request.client else None,
                allow_testclient=config.app_env == "test",
            ):
                response = error_response(
                    request,
                    403,
                    "local_only",
                    "Synthetic emulator API accepts loopback clients only",
                )
            else:
                response = await call_next(request)
        except Exception:  # noqa: BLE001 -- final HTTP boundary must return a safe 500
            # Exception text, URLs and payloads may contain private data.
            response = error_response(
                request, 500, "internal_error", "Internal server error"
            )
            # This fallback is outside CORSMiddleware. Preserve the explicit
            # allowlist so the website can read the safe error and request ID.
            origin = request.headers.get("origin")
            if origin is not None and origin in config.allowed_origins:
                response.headers["Access-Control-Allow-Origin"] = origin
                response.headers["Access-Control-Expose-Headers"] = (
                    "X-Request-ID, Retry-After"
                )
                response.headers["Vary"] = "Origin"
        finally:
            audit_request_id.reset(context)
        response.headers["X-Request-ID"] = request.state.request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Cache-Control"] = "no-store"
        response.headers["Content-Security-Policy"] = (
            "default-src 'none'; frame-ancestors 'none'"
        )
        response.headers["Referrer-Policy"] = "no-referrer"
        logger.info(
            json.dumps(
                {
                    "event": "http_request",
                    "request_id": request.state.request_id,
                    "method": request.method,
                    "status": response.status_code,
                }
            )
        )
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        return error_response(request, 422, "validation_error", "Invalid request")

    @app.exception_handler(DomainError)
    async def domain_error(request: Request, exc: DomainError) -> JSONResponse:
        response = error_response(request, exc.status, exc.code, exc.message)
        if exc.status == 401:
            response.headers["WWW-Authenticate"] = "Bearer"
        if exc.status == 429:
            response.headers["Retry-After"] = "60"
        return response

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, exc: HTTPException) -> JSONResponse:
        # Use standard text rather than echoing potentially sensitive details.
        from http import HTTPStatus

        return error_response(
            request, exc.status_code, "http_error", HTTPStatus(exc.status_code).phrase
        )

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    return app
