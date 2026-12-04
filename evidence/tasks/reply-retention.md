# Reply retention continuation - 4 December 2026

Resumed the existing user-assigned full-feature/backend work in the same worktree.
Read the account handoff, required project read order, ownership boundaries and
actual source/status. Preserved all pre-existing uncommitted work. No commits,
pushes, resets, deployment, credentials or Antigravity-owned client edits.

## Recovered implementation and additional coverage

Source was ahead of CURRENT_WORK.md: retention implementation and eight focused
tests already existed without a task-results record. Did not rebuild that work.
Reviewed `api/domain/messages.py`, `api/domain/privacy.py`, repository base/codec/
memory/Firestore implementations and `api/services/privacy.py`. Existing schema
snapshots and scoped replay-query index were also already present.

Candidate behavior: owner-triggered retention uses the existing configured chat
policy, tombstones inactive expired conversation replies/latest response/state,
removes sealed reply payloads from current and idempotency snapshots, and retains
reply identifiers and append-only audit metadata. Live versions advance; replay
versions/digests remain stable so retry cannot restore expired content. Planning
and finalization recheck incoming messages/replies/jobs. One conversation and at
most 100 replay documents are handled per bounded plan. Overflow fails closed
with `retention_limit`, without reporting completion.

This continuation adds tests in `api/tests/test_reply_retention.py` for identical
conversation IDs across tenants, stale-version rejection and safe fresh replies
after cleanup, plus progress/idempotency across successive bounded batches.
`api/integration/test_private_sales_context_integration.py` adds a full owner
plan/finalization/replay case for memory and Firestore. The Firestore variant is
present but has NOT run successfully here.

DECISION: preserve existing retention policy and conservative inactive-history
scope. Do not initiate legacy-data migration or treat this as approved real-user
privacy policy. Ordinary conversation writes still cannot rewrite reply history;
the privacy-only repository operation is separate.

## Exact checks observed

- `.\.venv\Scripts\python.exe -m pytest api/tests/test_reply_retention.py api/tests/test_private_replies.py api/tests/test_advisory_retention.py api/tests/test_contract_static.py api/tests/test_conversation_reads.py api/tests/test_conversation_takeover.py api/tests/test_messages.py api/tests/test_firestore_unit.py api/tests/test_firestore_nested_query.py -q`: **73 passed**. Includes mocked Firestore behavior; not an emulator result.
- `.\.venv\Scripts\python.exe -m pytest api/integration/test_private_sales_context_integration.py -k memory -q`: **5 passed, 5 deselected**. Memory-only subset, explicitly not the full integration gate.
- `.\.venv\Scripts\python.exe scripts/project.py lint`: **passed**, ruff/check/format and mypy (195 source files). Initial new-test format and protocol-inference errors were corrected before this passing rerun.
- `.\.venv\Scripts\python.exe scripts/project.py e2e-golden`: **passed twice**. Synthetic backend fixture driver; does not exercise AI extraction, clients or real providers.
- `.\.venv\Scripts\python.exe scripts/project.py verify`: **NOT PASSED**. Lint/types passed, then unit execution stalled after 22 dots; interrupted with exit 1. Security stage was not reached by this invocation.
- Isolated `api/tests/test_admission.py::test_chunked_body_is_replayed_once` under `faulthandler.dump_traceback_later(12, exit=True)`: **timed out, exit 1**. Captured diagnostic in `.local/retention-admission-diagnostic.log` shows `socket.accept` -> `_fallback_socketpair` -> asyncio Windows proactor loop construction. No socket-policy workaround attempted.
- `.\.venv\Scripts\python.exe -c "from scripts.project import PYTHON, firebase_command, run; run(firebase_command([PYTHON, '-m', 'pytest', 'api/integration/test_private_sales_context_integration.py', '-q']))"`: **failed, exit 1**, emulator hub port 4400 not active after 60000ms. Emulator shut down; pytest did not start. No integration success inferred.

- `.\.venv\Scripts\python.exe -m pytest api/tests/test_backend_owned_features.py -k retention -q`: **2 passed, 13 deselected**. Existing recoverable media/chat cleanup and catalog-photo protection regressions.
- `.\.venv\Scripts\python.exe scripts/project.py security`: **passed, exit 0**. Offline backend checks reported zero findings; directory and git-history gitleaks scans completed with no leaks found. Emulator processes had stopped before scanning.
- `git diff --check`: **passed** for tracked changes. Most implementation files remain untracked, so this is not a complete source diff review.

## Remaining boundaries

Full backend baseline and emulator gates remain blocked by localhost behavior.
Legacy plaintext encryption migration is unimplemented; active histories retain
old reply bodies until the entire history is inactive/expired; >100 replay records
require scoped operator review. Backup/derived-record retention and policy approval
remain separate real-user release requirements. No complete privacy claim.

Antigravity results are absent. Current clients/device/audio/photo/accessibility,
actual model extraction/tamper accuracy, fresh APK, combined release review and
human release/submission gates remain outstanding. Existing installed/deployed
versions do not establish acceptance of this local work.
