"""Production composition blueprint. Never invoked by tests or local default setup."""

import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from uuid import uuid4

import firebase_admin  # type: ignore[import-untyped]
import google.auth
from fastapi import FastAPI
from firebase_admin import credentials
from google.cloud import firestore

from api.ai_contracts import ExtractReceiptHandler
from api.app import create_app
from api.domain.jobs import JobKind
from api.domain.models import DomainError
from api.llm.gateway import (
    GeminiGateway,
    GeminiReceiptExtractor,
    GeminiVoiceTranscriber,
    VertexTransport,
)
from api.repo.firestore import FirestoreRepository
from api.security.auth import FirebaseTokenVerifier
from api.security.customer_vault import CustomerVault
from api.security.evidence_cloud import CloudEvidenceStorage, require_cloud
from api.security.sealed_text import SealedTextVault
from api.services.evidence import EvidenceService
from api.services.job_handlers import ReconcileClaimHandler
from api.services.jobs import JobService
from api.services.payments import PaymentService
from api.services.reconciliation import RuleReconciler
from api.settings import Settings
from api.voice_contracts import TranscribeVoiceHandler


def create_production_app() -> FastAPI:
    config = Settings()
    bucket = os.environ.get("EVIDENCE_BUCKET", "")
    secret = os.environ.get("REFERENCE_HMAC_KEY_HEX", "")
    # Refuse before credential discovery unless deployment configuration is explicit.
    if (
        config.app_env != "production"
        or len(secret) != 64
        or any(c not in "0123456789abcdefABCDEF" for c in secret)
    ):
        raise DomainError(
            "production_configuration",
            "Production environment and a 32-byte reference key are required",
            503,
        )
    require_cloud(config.firebase_project_id, bucket)
    customer_key = os.environ.get("CUSTOMER_DATA_KEY", "")
    if not customer_key:
        raise DomainError(
            "customer_key_required", "Explicit customer encryption key is required", 503
        )
    vault = CustomerVault(customer_key.encode("ascii"))
    if any(not origin.startswith("https://") for origin in config.allowed_origins):
        raise DomainError(
            "production_configuration", "Production HTTPS origins are required", 503
        )
    runtime_credentials, _ = google.auth.default(
        scopes=["https://www.googleapis.com/auth/cloud-platform"]
    )
    client = firestore.Client(
        project=config.firebase_project_id, credentials=runtime_credentials
    )
    firebase_app = None
    storage = None
    transport: VertexTransport | None = None
    try:
        firebase_app = firebase_admin.initialize_app(
            credentials.ApplicationDefault(),
            options={"projectId": config.firebase_project_id, "httpTimeout": 5},
            name="selleros-" + uuid4().hex,
        )
        storage = CloudEvidenceStorage(
            config.firebase_project_id,
            bucket,
            runtime_credentials,
            os.environ.get("SIGNED_URL_SERVICE_ACCOUNT"),
        )
        repo = FirestoreRepository(client)
        jobs = JobService(repo)
        payments = PaymentService(
            repo,
            simulation_sellers=frozenset({config.workflow_simulator_seller_id})
            if config.workflow_simulator_seller_id
            else frozenset(),
            reference_key=bytes.fromhex(secret),
            reconciler=RuleReconciler(),
            claim_scheduler=jobs.stage_claim_event,
        )
        payments.statement_scheduler = jobs.stage_statement_event
        app = create_app(
            config,
            commerce=payments,
            jobs=jobs,
            evidence=EvidenceService(repo, storage),
            customer_vault=vault,
            token_verifier=FirebaseTokenVerifier(firebase_app),
        )
        jobs.handlers[JobKind.INVESTIGATE_CLAIM] = ReconcileClaimHandler(payments)
        if config.ai_enabled:
            from api.llm.copilot_tools import GeminiToolAdvisoryReader
            from api.llm.sales import GeminiSalesExtractor
            from api.services.advisory import AdvisoryHandler
            from api.services.sales import SalesHandler

            transport = VertexTransport(
                config.firebase_project_id,
                runtime_credentials,
                model=config.ai_model,
                location=config.ai_location,
            )
            gateway = GeminiGateway(repo, transport, daily_calls=config.ai_daily_calls)
            jobs.handlers[JobKind.BUSINESS_ADVISORY] = AdvisoryHandler(
                app.state.advisory,
                app.state.insights,
                GeminiToolAdvisoryReader(gateway),
            )
            if config.chat_simulator_enabled:
                jobs.handlers[JobKind.SALES_MESSAGE] = SalesHandler(
                    app.state.messages,
                    payments,
                    GeminiSalesExtractor(gateway),
                    evidence=app.state.evidence,
                    customers=app.state.customers,
                )
            jobs.handlers[JobKind.EXTRACT_RECEIPT] = ExtractReceiptHandler(
                payments,
                app.state.evidence,
                GeminiReceiptExtractor(gateway),
                observation_vault=SealedTextVault(vault.fernet),
            )
            jobs.handlers[JobKind.TRANSCRIBE_VOICE] = TranscribeVoiceHandler(
                app.state.voice, app.state.messages, GeminiVoiceTranscriber(gateway)
            )
    except BaseException:
        if transport is not None:
            transport.close()
        if storage is not None:
            storage.close()
        if firebase_app is not None:
            firebase_admin.delete_app(firebase_app)
        client.close()  # type: ignore[no-untyped-call]
        raise

    closed = False

    def close_resources() -> None:
        nonlocal closed
        if not closed:
            closed = True
            try:
                if transport is not None:
                    transport.close()
            finally:
                try:
                    storage.close()
                finally:
                    try:
                        firebase_admin.delete_app(firebase_app)
                    finally:
                        client.close()  # type: ignore[no-untyped-call]

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        try:
            yield
        finally:
            close_resources()

    app.router.lifespan_context = lifespan
    app.state.close_resources = close_resources
    return app
