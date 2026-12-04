# Receipt image evidence infrastructure — 2026-12-02 PKT

Scope: backend assignment, infrastructure portion of T-014/SEC-20..23; AI extraction
belongs to the teammate. Baseline: developer confirmed 290 unit/API and 42 emulator
tests passed, exit 0.

Tests first: initial collection failed for missing modules; ten initial cases
passed after implementation. Expanded formats, animation, recovery, immutable
metadata, scope and storage transport tests. Import-time checks caught route
decorators before actor dependency definitions; moved routes after dependencies
and reran bootstrap/contracts. Added stricter quota test, six HTTP cases and three
memory/Firestore/Storage/Auth integration cases.

Changed: immutable pending/ready evidence model, codecs/repos, Pillow validation/
normalization, SHA-256/dHash, memory storage fake, loopback GCS adapter, staged
upload/verification/finalization, authenticated binary POST/metadata/content API,
bootstrap lifecycle, upload quota and typed OpenAPI (18 paths).

Dependency: Pillow==12.3.0 installed and pinned. Optional GCS imports isolated to
the emulator adapter; plain app import does not gain an undeclared SDK dependency.
The existing firebase extra supplies that SDK. No extraction, payment, claim,
allocation or outgoing-message mutation is added.

DECISION: limits 1 MiB raw, 4 MiB PNG, 4 MP, 4096 dimension, two decoders. Fresh RGB
pixels strip metadata; original hash retained. Hash is explicitly dhash rather than
mislabeled pHash. Local content uses authenticated API proxy; production signed
URLs/IAM unfinished. External upload is recoverable, not a multi-service atomic
commit: pending intent, upload, verify, ready. No risky cleanup on uncertain commit.

Review: authorize before CPU/storage and inside mutations; enforce tenant object
binding and immutable descriptors; verify actual hash/size before ready/on read;
no body in audit/log/job metadata. SDK does not consume metadata mediaLink for
download. Explicit demo/anonymous/loopback adapter rejects config changes. Rules
remain deny-all. No actual bucket-creation cloud call or credential discovery.

Primary docs and installed SDK/emulator source consulted:
- https://pillow.readthedocs.io/en/stable/handbook/security.html
- https://pillow.readthedocs.io/en/stable/reference/Image.html
- https://firebase.google.com/docs/emulator-suite/connect_storage
Emulator IAM and generation conditions are not production validation.

Validation: 243 selected tests passed in 6.08s; four original HTTP cases deselected
and nine HTTP modules excluded due to known session event-loop limitation. New
memory evidence integration passed; focused validator/limits pass. Ruff lint/format
and strict mypy pass (81 source files). Collection: 316 unit/API, 45 integration.
Six new HTTP cases, actual Storage/Firestore parity and real Auth/private-image
cases require developer-terminal execution. No test-file skip or full gate claim.

No real customer data, cloud resources/deploy, secrets, outbound messages/model
calls, commits/pushes/merges, task status or protected specification edit. Pending:
retention, signing/IAM, extraction/claim binding, storage deployment and release
security checks. Details: api/EVIDENCE_INGESTION.md.

Developer subsequently confirmed the full terminal gates: 316 unit/API tests and
45 emulator integration tests passed, including the new image/storage/Auth cases.
