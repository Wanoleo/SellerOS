"""Explicit synthetic local API composition. Never discovers cloud credentials."""

import os
from base64 import urlsafe_b64encode
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from hashlib import sha256
from uuid import uuid4

import firebase_admin  # type: ignore[import-untyped]  # SDK has no typing marker
from fastapi import FastAPI
from firebase_admin import credentials
from google.auth.credentials import AnonymousCredentials

from api.ai_contracts import ExtractReceiptHandler, ReceiptExtractor
from api.app import create_app
from api.domain.jobs import JobKind
from api.domain.models import DomainError
from api.domain.payments import DeterministicReconciler
from api.interfaces import SystemClock
from api.repo.local import emulator_repository
from api.security.auth import EmulatorTokenVerifier
from api.security.customer_vault import CustomerVault
from api.security.emulator import require_loopback_host
from api.security.evidence_emulator import EmulatorEvidenceStorage
from api.services.evidence import EvidenceService
from api.services.job_handlers import ReconcileClaimHandler
from api.services.jobs import JobService
from api.services.payments import PaymentService
from api.services.reconciliation import RuleReconciler
from api.settings import Settings
from api.voice_contracts import TranscribeVoiceHandler, VoiceTranscriber

# Public synthetic fixture key, explicitly selected only in loopback/demo mode.
# This is not a default or credential for production or real merchant records.
SYNTHETIC_REFERENCE_KEY = b"selleros-public-synthetic-emulator-reference-key"


class EmulatorCredentials(credentials.Base):  # type: ignore[misc]  # Untyped SDK base
    def get_credential(self) -> AnonymousCredentials:
        return AnonymousCredentials()  # type: ignore[no-untyped-call]  # Untyped SDK constructor


def create_emulator_app(
    settings: Settings | None = None,
    *,
    reconciler: DeterministicReconciler | None = None,
    receipt_extractor: ReceiptExtractor | None = None,
    voice_transcriber: VoiceTranscriber | None = None,
) -> FastAPI:
    config = settings or Settings()
    if (
        config.app_env not in {"local", "test"}
        or not config.demo_enabled
        or config.llm_mode not in {"fake", "recorded"}
        or not config.firebase_project_id.startswith("demo-")
    ):
        raise DomainError(
            "emulator_required", "Synthetic local/test configuration required", 503
        )
    for name, configured in (
        ("FIRESTORE_EMULATOR_HOST", config.firestore_emulator_host),
        ("FIREBASE_AUTH_EMULATOR_HOST", config.firebase_auth_emulator_host),
    ):
        actual = os.environ.get(name, "")
        require_loopback_host(actual)
        if configured != actual:
            raise DomainError(
                "emulator_required", "Settings and emulator environment must agree", 503
            )
    if config.firebase_storage_emulator_host is not None:
        require_loopback_host(config.firebase_storage_emulator_host)
    repo = emulator_repository(config.firebase_project_id)
    try:
        firebase_app = firebase_admin.initialize_app(
            EmulatorCredentials(),
            options={"projectId": config.firebase_project_id, "httpTimeout": 5},
            name="selleros-emulator-" + uuid4().hex,
        )
    except BaseException:
        repo.client.close()
        raise

    closed = False
    evidence_storage: EmulatorEvidenceStorage | None = None

    def close_resources() -> None:
        nonlocal closed
        if not closed:
            closed = True
            try:
                if evidence_storage is not None:
                    evidence_storage.close()
            finally:
                try:
                    firebase_admin.delete_app(firebase_app)
                finally:
                    repo.client.close()

    try:
        clock = SystemClock()
        jobs = JobService(repo, clock=clock)
        payments = PaymentService(
            repo,
            clock=clock,
            demo_enabled=True,
            reference_key=SYNTHETIC_REFERENCE_KEY,
            reconciler=reconciler or RuleReconciler(),
            claim_scheduler=jobs.stage_claim_event,
        )
        jobs.handlers[JobKind.INVESTIGATE_CLAIM] = ReconcileClaimHandler(payments)
        payments.statement_scheduler = jobs.stage_statement_event
        evidence = None
        if config.firebase_storage_emulator_host is not None:
            evidence_storage = EmulatorEvidenceStorage(
                config.firebase_project_id, config.firebase_storage_emulator_host
            )
            evidence = EvidenceService(repo, evidence_storage, clock=clock)
        if receipt_extractor is not None:
            if evidence is None:
                raise DomainError(
                    "storage_required",
                    "Receipt extraction requires private storage",
                    503,
                )
            jobs.handlers[JobKind.EXTRACT_RECEIPT] = ExtractReceiptHandler(
                payments, evidence, receipt_extractor
            )
        app = create_app(
            config,
            commerce=payments,
            jobs=jobs,
            evidence=evidence,
            customer_vault=CustomerVault(
                urlsafe_b64encode(
                    sha256(b"selleros-public-synthetic-customer-key").digest()
                )
            ),
            token_verifier=EmulatorTokenVerifier(
                firebase_app, config.firebase_auth_emulator_host or ""
            ),
        )
    except BaseException:
        close_resources()
        raise

    @asynccontextmanager
    async def local_lifespan(application: FastAPI) -> AsyncIterator[None]:
        try:
            yield
        finally:
            close_resources()

    if voice_transcriber is not None:
        if app.state.voice is None or app.state.messages is None:
            close_resources()
            raise DomainError(
                "storage_required", "Voice transcription requires private storage", 503
            )
        jobs.handlers[JobKind.TRANSCRIBE_VOICE] = TranscribeVoiceHandler(
            app.state.voice, app.state.messages, voice_transcriber
        )
    app.router.lifespan_context = local_lifespan
    app.state.firebase_app = firebase_app
    app.state.require_loopback = True
    app.state.close_resources = close_resources
    return app
