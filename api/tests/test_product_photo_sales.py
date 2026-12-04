import pytest

from api.domain.jobs import JobKind, JobStatus
from api.domain.models import DomainError
from api.domain.sales import SalesItem, SalesRequest, SalesState
from api.security.evidence_storage import MemoryEvidenceStorage
from api.services.commerce import CommerceService
from api.services.evidence import EvidenceService
from api.services.sales import SalesHandler
from api.tests.test_evidence import png
from api.tests.test_messages import setup


def test_product_photo_only_quotes_known_catalog_and_never_confirms() -> None:
    messages, jobs, repo, actor = setup()
    evidence = EvidenceService(repo, MemoryEvidenceStorage(), clock=messages.clock)
    photo = evidence.upload(actor, "photo", png(), "image/png")
    commerce = CommerceService(repo, clock=messages.clock)
    product = commerce.create_product(
        actor, "p", "Box", 150000, 140000, 5, photo_evidence_ids=[photo.id]
    )

    class Extractor:
        def extract(
            self, text: str, catalog: list[dict[str, object]], previous: SalesState
        ) -> SalesRequest:
            raise AssertionError("Photo must use the bounded image boundary")

        def extract_image(
            self,
            image: bytes,
            catalog: list[dict[str, object]],
            photos: list[tuple[str, bytes]],
            previous: SalesState,
        ) -> SalesRequest:
            assert image.startswith(b"\x89PNG") and photos[0][0] == product.id
            return SalesRequest(
                items=[SalesItem(product_id=product.id, quantity=0)],
                payment_mode=None,
                language="en",
                uncertain=False,
            )

    jobs.handlers[JobKind.SALES_MESSAGE] = SalesHandler(
        messages, commerce, Extractor(), evidence=evidence
    )
    job = messages.ingest_product_photo(
        actor, "incoming", "conversation", "client", photo.id
    )
    result = jobs.run_once(actor, job.id, "worker")
    assert result is not None and result.status == JobStatus.SUCCEEDED
    state = SalesState.model_validate_json(
        messages.get_conversation(actor, "conversation").sales_state or "{}"
    )
    assert state.items[0].product_id == product.id and not state.quote_id
    with repo.transaction(actor.seller_id) as data:
        assert not data.orders and not data.allocations and not data.approvals


def test_product_photo_rejects_missing_evidence_and_reused_client_binding() -> None:
    messages, _, repo, actor = setup()
    evidence = EvidenceService(repo, MemoryEvidenceStorage(), clock=messages.clock)
    photo = evidence.upload(actor, "photo", png(), "image/png")
    with pytest.raises(DomainError):
        messages.ingest_product_photo(
            actor, "missing", "conversation", "client", "missing"
        )
    messages.ingest_text(actor, "text", "conversation", "same-client", "Hello")
    with pytest.raises(DomainError):
        messages.ingest_product_photo(
            actor, "image", "conversation", "same-client", photo.id
        )
