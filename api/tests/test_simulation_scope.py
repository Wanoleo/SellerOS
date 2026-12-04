import pytest

from api.domain.models import Actor, DomainError, Role
from api.repo.memory import MemoryRepository
from api.services.commerce import CommerceService
from api.settings import Settings


def test_simulation_capability_is_explicit_and_tenant_scoped() -> None:
    repo = MemoryRepository()
    service = CommerceService(repo, simulation_sellers=frozenset({"demo-seller"}))
    service.require_simulation(Actor("owner", "demo-seller", Role.OWNER))
    with pytest.raises(DomainError):
        service.require_simulation(Actor("owner", "other-seller", Role.OWNER))
    assert not service.demo_enabled


def test_production_accepts_only_explicit_workflow_simulation_scope() -> None:
    settings = Settings(
        app_env="production",
        llm_mode="live",
        firebase_project_id="project",
        workflow_simulator_seller_id="demo-seller",
    )
    assert (
        settings.workflow_simulator_seller_id == "demo-seller"
        and not settings.demo_enabled
    )
