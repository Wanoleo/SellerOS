# Firestore nested collection query fix — 2026-12-01

Developer output: 270 unit/API cases passed; two of 37 emulator cases failed.
Pagination parity and authenticated history read share the same root cause:
StructuredQuery collection_id was conversations/conversation/messages with parent
sellers/{sid}. Firestore requires leaf collection ID messages with parent
sellers/{sid}/conversations/conversation.

The earlier offline SDK check verified only the assembled document path, which
was insufficient to validate query serialization. Added a regression using real
SDK references and query protobuf serialization, mocking only stream transport;
anonymous explicit credentials and a demo project avoid ADC/network. It failed
before the fix with the exact malformed parent/selector pair and passed afterward.
It also confirms existing nested document paths are preserved.

Changed shared reference construction to traverse validated collection/document
segments explicitly. Both point reads/writes and queries use that helper. Cache
keys, bounded queries, transaction reads-before-writes, membership checks, persisted
paths and error handling remain in place. No data migration/reset or dependency
change. No failing integration test was skipped or weakened.

Validation after fix: 212 selected unit tests pass (four original HTTP cases
deselected; seven HTTP modules excluded due to the known session event-loop
limitation). All 11 memory integration cases pass (26 other cases not selected).
Ruff lint/format and strict mypy pass (69 source files). Full unit/API collection
is now 271 cases; integration collection remains 37. Actual emulator rerun still
required. No assertion that those 37 cases now pass until observed.

No cloud resources, real credentials/customer data, deploy, outgoing messages,
commit/push/merge, task-status change or protected specification edit.

Developer-terminal confirmation: all 271 unit/API cases passed in 8.50s; all 37
emulator integrations passed in 59.15s, script exit 0. The nested history query and
real Auth history read now pass. This closes the reported defect's verification
gap; the existing deprecation warning remains.
