from collections.abc import Iterator
from unittest.mock import MagicMock, patch

from google.auth.credentials import AnonymousCredentials
from google.cloud import firestore
from google.cloud.firestore_v1.query import Query

from api.repo.firestore import FirestoreUnitOfWork


def test_message_query_serializes_leaf_collection_under_correct_tenant_parent() -> None:
    # Real SDK references/serialization, mocked transport: never call a server or ADC.
    credentials = AnonymousCredentials()  # type: ignore[no-untyped-call]
    client = firestore.Client(project="demo-selleros-local", credentials=credentials)
    root = client.collection("sellers").document("synthetic-seller")
    observed: list[tuple[str, str]] = []

    def stream(
        query: Query, *, transaction: object, timeout: float
    ) -> Iterator[object]:
        parent = query._parent.parent
        assert parent is not None
        observed.append((parent.path, query._to_protobuf().from_[0].collection_id))
        return iter(())

    try:
        uow = FirestoreUnitOfWork(root, MagicMock())
        assert uow._ref("conversations/conversation/messages", "message").path == (
            "sellers/synthetic-seller/conversations/conversation/messages/message"
        )
        with patch.object(Query, "stream", autospec=True, side_effect=stream):
            assert uow.list_messages("conversation", 2, 1) == []
        assert observed == [
            ("sellers/synthetic-seller/conversations/conversation", "messages")
        ]
    finally:
        client.close()  # type: ignore[no-untyped-call]
