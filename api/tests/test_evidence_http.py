import pytest
from fastapi.testclient import TestClient

from api.app import create_app
from api.domain.models import DomainError
from api.security.limits import ApiLimits
from api.services.commerce import CommerceService
from api.settings import Settings
from api.tests.test_evidence import png, setup


class Verifier:
    def verify(self, token: str) -> str:
        if token != "synthetic-token":
            raise DomainError("unauthorized", "Invalid authentication token", 401)
        return "owner"


def test_binary_upload_metadata_and_private_png_contract() -> None:
    evidence, repo, _, _ = setup()
    app = create_app(
        Settings(app_env="test"),
        commerce=CommerceService(repo),
        evidence=evidence,
        token_verifier=Verifier(),
    )
    client = TestClient(app)
    headers = {
        "Authorization": "Bearer synthetic-token",
        "Content-Type": "image/png",
        "Idempotency-Key": "upload",
    }
    response = client.post("/sellers/seller/evidence", content=png(), headers=headers)
    assert response.status_code == 201 and response.json()["status"] == "ready"
    assert "file_ref" not in response.json()
    assert (
        client.post("/sellers/seller/evidence", content=png(), headers=headers).json()
        == response.json()
    )
    url = f"/sellers/seller/evidence/{response.json()['id']}"
    assert client.get(url, headers=headers).json() == response.json()
    image = client.get(url + "/content", headers=headers)
    assert image.status_code == 200 and image.headers["content-type"] == "image/png"
    assert image.headers["cache-control"] == "no-store" and image.content == png()
    assert client.get(url + "/content").status_code == 401


@pytest.mark.parametrize(
    "case,status",
    [("tenant", 404), ("signature", 422), ("too_large", 413), ("missing_key", 422)],
)
def test_evidence_http_denials(case: str, status: int) -> None:
    evidence, repo, _, _ = setup()
    client = TestClient(
        create_app(
            Settings(app_env="test"),
            commerce=CommerceService(repo),
            evidence=evidence,
            token_verifier=Verifier(),
        )
    )
    headers = {
        "Authorization": "Bearer synthetic-token",
        "Content-Type": "image/png",
        "Idempotency-Key": "upload",
    }
    sid, data = "seller", png()
    if case == "tenant":
        sid = "other"
    elif case == "signature":
        data = b"MZexecutable"
    elif case == "too_large":
        data = b"x" * 1_048_577
    else:
        headers.pop("Idempotency-Key")
    response = client.post(f"/sellers/{sid}/evidence", content=data, headers=headers)
    assert response.status_code == status
    assert response.json()["request_id"] == response.headers["x-request-id"]
    with repo.transaction("seller") as tenant:
        assert not tenant.evidence


def test_uploads_use_stricter_quota_and_disabled_storage_fails_closed() -> None:
    evidence, repo, _, _ = setup()
    app = create_app(
        Settings(app_env="test"),
        commerce=CommerceService(repo),
        evidence=evidence,
        token_verifier=Verifier(),
    )
    app.state.api_limits = ApiLimits(repo, user_uploads=1)
    client = TestClient(app)
    headers = {
        "Authorization": "Bearer synthetic-token",
        "Content-Type": "image/png",
        "Idempotency-Key": "upload",
    }
    assert (
        client.post(
            "/sellers/seller/evidence", content=png(), headers=headers
        ).status_code
        == 201
    )
    response = client.post("/sellers/seller/evidence", content=png(), headers=headers)
    assert response.status_code == 429 and response.headers["retry-after"] == "60"
    app.state.evidence = None
    assert (
        client.get("/sellers/seller/evidence/missing", headers=headers).status_code
        == 503
    )
