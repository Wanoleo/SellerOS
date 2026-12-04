from concurrent.futures import ThreadPoolExecutor

import pytest

from api.domain.models import Actor, DomainError, Role
from api.repo.memory import MemoryRepository
from api.services.commerce import CommerceService
from api.services.statement_csv import (
    normalize_reference,
    parse_amount,
    parse_csv,
    reference_digest,
)

KEY = b"synthetic-reference-key-for-tests-only"
CSV = "Transaction ID,Amount,Timestamp,Sender Last4\nTXN-A1,5000,2026-12-01T12:00:00+05:00,1234\n"


@pytest.mark.parametrize(
    ("text", "expected"),
    [("Rs. 5,000/-", 500000), ("PKR 12.05", 1205), ("۵۰۰۰.۵", 500050), ("0.01", 1)],
)
def test_paisa_parsing(text: str, expected: int) -> None:
    assert parse_amount(text) == expected


@pytest.mark.parametrize(
    "text", ["-5", "1e3", "1.001", "NaN", "5,00", "1,2,3", "=5000", "0", "USD 10"]
)
def test_bad_amounts_rejected(text: str) -> None:
    with pytest.raises(DomainError):
        parse_amount(text)


def test_normalization_and_keyed_tenant_scoping() -> None:
    assert normalize_reference(" txn-a 1 ") == "TXNA1"
    assert reference_digest("seller-a", "txn-a1", KEY) == reference_digest(
        "seller-a", "TXN A1", KEY
    )
    assert reference_digest("seller-a", "txn-a1", KEY) != reference_digest(
        "seller-b", "txn-a1", KEY
    )
    with pytest.raises(DomainError):
        reference_digest("seller-a", "txn-a1", b"short")


def test_csv_errors_are_bounded_and_do_not_echo_input() -> None:
    result = parse_csv(
        CSV + "TXN-B2,private-invalid-value,2026-12-01T12:00:00+05:00,1234\n"
    )
    assert len(result.rows) == 1
    assert result.errors[0].row == 3
    assert "private-invalid-value" not in str(result.errors)
    offset = result.rows[0].ts.utcoffset()
    assert offset is not None and offset.total_seconds() == 0


@pytest.mark.parametrize(
    "text", ["txn_id,amount\na,1\n", "txn_id,amount,timestamp,txn id\na,1,x,a\n"]
)
def test_invalid_headers(text: str) -> None:
    with pytest.raises(DomainError):
        parse_csv(text)


def test_oversized_input_and_too_many_rows() -> None:
    for text in ("x" * 262145, CSV + (CSV.splitlines()[1] + "\n") * 100):
        with pytest.raises(DomainError):
            parse_csv(text)


def service() -> tuple[CommerceService, MemoryRepository, Actor]:
    repo = MemoryRepository()
    repo.seed_member("seller", "owner", Role.OWNER)
    return (
        CommerceService(repo, reference_key=KEY),
        repo,
        Actor("owner", "seller", Role.OWNER),
    )


def test_import_is_atomic_deduplicated_and_replayable() -> None:
    backend, repo, actor = service()
    first = backend.import_statement_csv(actor, "import-one", CSV)
    assert first.status == "confirmed" and first.imported_rows == 1
    assert backend.import_statement_csv(actor, "import-one", CSV) == first
    second = backend.import_statement_csv(actor, "import-two", CSV)
    assert second.imported_rows == 0 and second.duplicate_rows == 1
    with repo.transaction("seller") as data:
        assert len(data.statement_rows) == 1
        assert len(data.statement_imports) == 2
        assert len(data.audit) == 2
        assert "TXNA1" not in repr(data.statement_rows)


def test_conflicting_reimport_rolls_back() -> None:
    backend, repo, actor = service()
    backend.import_statement_csv(actor, "original", CSV)
    with pytest.raises(DomainError) as caught:
        backend.import_statement_csv(actor, "changed", CSV.replace(",5000,", ",6000,"))
    assert caught.value.code == "statement_conflict"
    with repo.transaction("seller") as data:
        assert len(data.statement_imports) == 1
        assert next(iter(data.statement_rows.values())).amount_paisa == 500000


def test_parallel_imports_create_one_statement_row() -> None:
    backend, repo, actor = service()
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(
            pool.map(
                lambda i: backend.import_statement_csv(actor, f"import-{i}", CSV),
                range(12),
            )
        )
    assert sum(r.imported_rows for r in results) == 1
    with repo.transaction("seller") as data:
        assert len(data.statement_rows) == 1


def test_import_requires_membership_and_configured_key() -> None:
    backend, repo, actor = service()
    with pytest.raises(DomainError):
        backend.import_statement_csv(Actor("intruder", "seller", Role.OWNER), "i", CSV)
    with pytest.raises(DomainError) as missing:
        CommerceService(repo).import_statement_csv(actor, "i", CSV)
    assert missing.value.status == 503


def test_batch_conflict_rolls_back_earlier_valid_row() -> None:
    backend, repo, actor = service()
    backend.import_statement_csv(actor, "original", CSV)
    incoming = (
        CSV.replace("TXN-A1", "TXN-B2")
        + CSV.splitlines()[1].replace(",5000,", ",6000,")
        + "\n"
    )
    with pytest.raises(DomainError):
        backend.import_statement_csv(actor, "conflict", incoming)
    with repo.transaction("seller") as data:
        assert len(data.statement_rows) == 1
        assert len(data.statement_imports) == 1


def test_unparseable_rows_never_create_payment_records() -> None:
    backend, repo, actor = service()
    result = backend.import_statement_csv(
        actor, "bad", CSV.replace(",5000,", ",not-money,")
    )
    assert result.imported_rows == 0 and len(result.row_errors) == 1
    with repo.transaction("seller") as data:
        assert not data.statement_rows
        assert not data.allocations


def test_direction_timezone_and_unicode_input_fail_safely() -> None:
    assert parse_csv(CSV.replace("+05:00", "")).errors[0].code == "invalid_time"
    debit = "txn_id,amount,timestamp,direction\nA1,5000,2026-12-01T12:00:00Z,debit\n"
    assert parse_csv(debit).errors[0].code == "not_credit"
    with pytest.raises(DomainError):
        parse_csv("\ud800")


def test_import_codec_preserves_errors_and_metadata() -> None:
    from api.domain.models import StatementImport, StatementRow
    from api.repo.codec import decode, decode_result, encode, encode_result

    backend, repo, actor = service()
    record = backend.import_statement_csv(
        actor, "partial", CSV + "B2,bad,2026-12-01T12:00:00Z,1234\n"
    )
    assert decode(StatementImport, encode(record)) == record
    assert decode_result(encode_result(record)) == record
    with repo.transaction("seller") as data:
        row = next(iter(data.statement_rows.values()))
    assert decode(StatementRow, encode(row)) == row
    with pytest.raises(DomainError):
        decode(StatementRow, encode(row) | {"reference_digest": "0" * 64})
