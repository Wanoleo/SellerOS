from fastapi.testclient import TestClient

from api.app import create_app
from api.domain.jobs import JobKind
from api.services.advisory import AdvisoryHandler
from api.services.jobs import JobService
from api.settings import Settings
from api.tests.test_backend_owned_features import RecentVerifier, environment
from api.tests.test_business_advisory import Reader


def test_advisory_http_contract_auth_isolation_and_polling() -> None:
    payments, images, customers, _, owner, clock = environment()
    jobs = JobService(payments.repo, clock=clock)
    app = create_app(
        Settings(app_env="test"),
        commerce=payments,
        jobs=jobs,
        evidence=images,
        customer_vault=customers.vault,
        token_verifier=RecentVerifier(),
    )
    jobs.handlers[JobKind.BUSINESS_ADVISORY] = AdvisoryHandler(
        app.state.advisory, app.state.insights, Reader()
    )
    client = TestClient(app)
    base = "/sellers/seller"
    headers = {"Authorization": "Bearer owner", "Idempotency-Key": "ask"}
    assert (
        client.post(base + "/copilot/ask-ai", json={"text": "today income"}).status_code
        == 401
    )
    accepted = client.post(
        base + "/copilot/ask-ai", json={"text": "today income"}, headers=headers
    )
    assert accepted.status_code == 202, accepted.text
    ids = accepted.json()
    path = base + "/advisories/" + ids["advisory_id"]
    assert client.get(path, headers=headers).json()["ready"] is False
    jobs.run_once(owner, ids["run_id"], "worker")
    result = client.get(path, headers=headers)
    assert result.status_code == 200 and result.json()["ready"] is True
    assert result.json()["result"]["numbers"]["fulfilled_revenue_paisa"] == 0
    assert "sealed" not in result.text
    assert (
        client.get(path.replace("/seller/", "/other/"), headers=headers).status_code
        == 404
    )
    assert (
        client.get(
            path, headers=headers | {"Authorization": "Bearer staff"}
        ).status_code
        == 404
    )
    assert (
        client.post(
            base + "/copilot/ask-ai",
            json={"text": "question", "task": "mark_paid"},
            headers=headers,
        ).status_code
        == 422
    )
    restock = client.post(
        base + "/inventory/explain",
        json={"language": "en"},
        headers=headers | {"Idempotency-Key": "restock"},
    )
    assert restock.status_code == 202
    jobs.run_once(owner, restock.json()["run_id"], "worker")
    restock_result = client.get(
        base + "/advisories/" + restock.json()["advisory_id"], headers=headers
    )
    assert (
        restock_result.status_code == 200
        and restock_result.json()["result"]["mode"] == "ai_explanation"
    )
