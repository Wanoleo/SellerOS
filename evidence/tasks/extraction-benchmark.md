# Extraction benchmark continuation - 4 December 2026

Continued the user-assigned full-feature backend/evaluation work, preserving the
Codex/Antigravity file boundaries. No deployment, commit, provider call or credential
change. Antigravity results were still absent at the start of this batch.

## Implementation

- `api/extraction_eval.py`: offline scorer for labeled chat, receipt and voice
  extraction outputs. Exact case/field scores, missing coverage, voice word error
  rate and advisory-tamper confusion matrix/precision/recall are independent of
  payment-rule evaluation. Financial actions are not available.
- Strict integer-versus-boolean comparison, bounded input documents/transcripts,
  duplicate/unknown prediction rejection, exact corpus digest binding, asset
  hash/path checks, nonempty synthetic labels and explicit prediction provenance.
  Reports contain case IDs and metrics rather than raw source/transcript content.
- `api/build_extraction_corpus.py`: reproducible 20 rendered synthetic receipt
  images (ten obvious pasted amounts) and twelve English/Urdu/Roman Urdu shopping
  requests with catalog/quantity/payment labels. No real bank branding/customer data.
- `eval/README.md`: run instructions, schema/provenance, failure denominators and
  scope limits. Corpus and empty prediction template are in `eval/`.

## Observed checks

- Extraction-specific tests: 10; combined focused backend tests including prior
  sales/advisory/voice/privacy/approval/handoff regressions: **70 passed**.
- Project backend lint/format/mypy: passed, 193 source files checked by mypy.
- Corpus rebuilt successfully: 32 cases, 20 PNG inputs; test confirms deterministic
  digest, real input files and matching asset hashes.
- Empty prediction template scored by CLI: exit 1 as intended, 0/32 evaluated,
  complete=false, measured_model_accuracy=false. Result:
  `evidence/AI_EXTRACTION_RESULTS.json`.
- `python scripts/project.py security`: passed; offline checks zero findings,
  directory and git-history gitleaks scans no leaks found.

## Limits and next action

No extraction model was called. Actual receipt/chat accuracy remains unmeasured.
There are no voice recordings in this corpus; support in the scorer is not voice
acceptance evidence. Model execution provenance is operator-declared and cannot
be authenticated by this offline scorer. Do not populate outputs from labels.
The expected labels are available only to the scorer, not as model input.

The receipt set is deliberately simple English rendering and obvious visual edits;
it does not measure subtle forgery, real receipts or multilingual OCR. Supply
actual synthetic-run outputs through the existing runtime extractors under an
explicitly approved model budget, then score them. Keep deterministic rules/ledger
results separate. Pilot/device acceptance and broad language/real-world accuracy
remain unproven.

The full verify/emulator gates remain blocked on the previously recorded localhost
socket behavior; this batch does not convert focused tests into a full-gate pass.
No new APK, release or Antigravity client completion is claimed.
