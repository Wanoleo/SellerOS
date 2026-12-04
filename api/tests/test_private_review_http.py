from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

from api.app import create_app
from api.demo import synthetic_receipt
from api.domain.backend import ReceiptSubmission
from api.domain.jobs import JobKind
from api.domain.models import PaymentMode
from api.receipt_observations import ReceiptObservations
from api.security.sealed_text import SealedTextVault
from api.services.jobs import JobService
from api.settings import Settings
from api.tests.test_backend_owned_features import RecentVerifier, environment
from api.tests.test_voice import Transcriber, wav
from api.voice_contracts import TranscribeVoiceHandler


def test_private_review_routes_authorize_tenant_requester_and_redact_ciphertext() -> (
    None
):
    payments, images, customers, _, owner, clock = environment()
    jobs = JobService(payments.repo, clock=clock)
    app = create_app(
        Settings(app_env="test", demo_enabled=True),
        commerce=payments,
        evidence=images,
        jobs=jobs,
        customer_vault=customers.vault,
        token_verifier=RecentVerifier(),
    )
    client = TestClient(app)
    headers = {
        "Authorization": "Bearer owner",
        "Idempotency-Key": "question",
        "Content-Type": "audio/wav",
    }
    path = "/sellers/seller/copilot/voice"
    assert (
        client.post(
            path, content=wav(), headers={"Content-Type": "audio/wav"}
        ).status_code
        == 401
    )
    accepted = client.post(path, content=wav(), headers=headers)
    assert accepted.status_code == 202, accepted.text
    vid, run = accepted.json()["voice_id"], accepted.json()["run_id"]
    assert client.post(path, content=wav(), headers=headers).json() == accepted.json()
    assert client.get(path + "/" + vid, headers=headers).status_code == 409
    jobs.handlers[JobKind.TRANSCRIBE_VOICE] = TranscribeVoiceHandler(
        app.state.voice, app.state.messages, Transcriber(9800)
    )
    jobs.run_once(owner, run, "worker")
    review = client.get(path + "/" + vid, headers=headers)
    assert review.status_code == 200 and review.json()["requires_review"] is True
    assert "sealed" not in review.text and "munafa" not in review.text
    metadata = client.get("/sellers/seller/voice/" + vid, headers=headers)
    assert metadata.status_code == 200 and "transcript_sealed" not in metadata.json()
    for target, auth in [
        (path.replace("/seller/", "/other/") + "/" + vid, headers),
        (path + "/" + vid, headers | {"Authorization": "Bearer staff"}),
    ]:
        assert client.get(target, headers=auth).status_code == 404

    product = payments.create_product(owner, "product", "Box", 150000, 100000, 2)
    order = payments.confirm_order(
        owner, "order", "customer", [(product.id, 1)], PaymentMode.PREPAID
    )
    image = images.upload(owner, "image", synthetic_receipt("TEST-HTTP"), "image/png")
    fields = ReceiptObservations(channel="JazzCash", confidence_bps={"channel": 9800})
    vault = SealedTextVault(customers.vault.fernet)
    sealed = vault.seal(
        owner.seller_id, "submission", "receipt-observations", fields.model_dump_json()
    )
    payments.repo.run(
        owner.seller_id,
        lambda uow: uow.put_receipt_submission(
            ReceiptSubmission(
                "submission", order.id, image.id, order.version, clock.now()
            )
        ),
    )
    payments.repo.run(
        owner.seller_id,
        lambda uow: uow.put_receipt_submission(
            ReceiptSubmission(
                "submission",
                order.id,
                image.id,
                order.version,
                clock.now(),
                claim_id="claim",
                version=2,
                observations_sealed=sealed,
            )
        ),
    )
    observation_path = "/sellers/seller/evidence/" + image.id + "/observations"
    assert client.get(observation_path).status_code == 401
    result = client.get(observation_path, headers=headers)
    assert result.status_code == 200 and result.json()[0]["advisory_only"] is True
    assert (
        result.json()[0]["fields"]["channel"] == "JazzCash"
        and sealed not in result.text
    )
    assert (
        client.get(
            observation_path.replace("/seller/", "/other/"), headers=headers
        ).status_code
        == 404
    )
    app.state.receipt_observation_vault = SealedTextVault(Fernet(Fernet.generate_key()))
    assert client.get(observation_path, headers=headers).status_code == 503
