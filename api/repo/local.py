"""Explicit emulator-only composition. Never discovers cloud credentials."""

import os

from google.auth.credentials import AnonymousCredentials
from google.cloud import firestore

from api.domain.models import DomainError
from api.repo.firestore import FirestoreRepository
from api.security.emulator import require_loopback_host


def emulator_repository(project_id: str) -> FirestoreRepository:
    if not project_id.startswith("demo-"):
        raise DomainError(
            "emulator_required",
            "Explicit loopback emulator and demo project required",
            503,
        )
    require_loopback_host(os.environ.get("FIRESTORE_EMULATOR_HOST", ""))
    credentials = AnonymousCredentials()  # type: ignore[no-untyped-call]  # SDK constructor is untyped
    return FirestoreRepository(
        firestore.Client(project=project_id, credentials=credentials)
    )
