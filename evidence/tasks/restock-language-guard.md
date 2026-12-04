# Multilingual restock commentary guard - 4 December 2026

Continued existing backend/full-feature work. Source review found the qualitative
restock guard rejected only some English number words and digit characters. Urdu
and Roman Urdu quantities, English `dozen`, Unicode fractions and Urdu payment
verification claims could pass as commentary despite the qualitative-only prompt.

Tests first: five new negative cases failed before implementation; three supported
qualitative-language cases already passed. `validate_restock_explanation` in
`api/llm/advisory.py` now normalizes compatibility characters/format marks, rejects
Unicode numeric characters, expanded English quantities/payment terms and known
Urdu/Roman Urdu quantity/payment forms. Computed inventory facts/citations remain
separate and unchanged. Invalid commentary fails to human review; there is no
purchase, payment or dispatch mutation.

This conservative lexical guard is not semantic truth verification or complete
coverage of all spelling variants. Commentary remains advisory and may never own
business figures; the quantitative UI values come from deterministic code.

`.\.venv\Scripts\python.exe -m pytest api/tests/test_advisory_gateway.py api/tests/test_business_advisory.py -q`: **38 passed**, exit 0. Covers the five previously failing negatives and positive EN/Urdu/Roman Urdu cases, alongside existing advisory/gateway behavior.

Combined backend regression: **349 passed**; lint/types: **passed**, 198 source
files; deterministic evaluation: **60/60, zero incorrect verifications**;
`project.py reliability`: **all twenty repetitions passed**, each 8 passed /
59 deselected. Exact commands are in `backend-away-continuation.md`. These are
targeted/service checks, not HTTP/Firestore or sustained API load acceptance.
Full HTTP/emulator baseline remains blocked; client verification failures are
recorded in `model-input-redaction.md`. No credentials, real model calls, migration,
commit, push, deployment or Antigravity-owned source edits.
