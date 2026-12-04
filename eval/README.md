# Synthetic extraction benchmark

This is separate from `api.evaluation`, which measures deterministic payment rules.
The corpus contains 20 rendered English receipts (ten obvious pasted-amount edits)
and twelve English/Urdu/Roman Urdu chat requests. It is intentionally simple and
does not establish real-world OCR, fraud detection or multilingual performance.
There are no human voice recordings yet. The scorer supports voice labels with
`expected.text` and `expected.language`, but does not fabricate speech measurements.

Rebuild reproducibly with the project Python:

```powershell
.\.venv\Scripts\python.exe -m api.build_extraction_corpus
```

Give the runtime model the case's `input` only, never `expected`. Receipt assets
and SHA-256 values are in `extraction_cases.json`. Use the existing receipt and
sales extractors and save normalized output objects from an actual synthetic run.
Receipt timestamps must be normalized to UTC ISO strings; money is integer paisa
computed by code. For unreadable/failed extraction record an empty output object,
so a failure remains in the denominator. Preserve the original raw run evidence
privately; do not commit credentials, customer data or raw provider logs.

Copy `predictions.template.json` to a local run file. Set actual `model`, `run_id`
and mode (`live`, `recorded` or `fake`), then add:

```json
{"id": "case ID from the manifest", "output": {"field": "extracted value"}}
```

Score the completed run without network or model calls:

```powershell
.\.venv\Scripts\python.exe -m api.extraction_eval --labels eval/extraction_cases.json --predictions .local/extraction-run.json
```

The report is `evidence/AI_EXTRACTION_RESULTS.json`. Missing cases produce a
nonzero exit and an incomplete report, unknown/duplicate IDs and a wrong corpus
digest are rejected. Exact-match and field scores, voice word error rate and
tamper confusion/precision/recall are separate. Undefined ratios are null.
Scores over supplied cases must be read alongside coverage/completeness.

Prediction provenance is declared by the operator; the offline scorer cannot
authenticate whether an external model ran. Fake outputs are explicitly excluded
from measured model accuracy. Do not fill predictions from expected labels or
present fake-provider/empty-template runs as measured AI results. No model has
been run merely by generating the corpus or testing this scorer.
