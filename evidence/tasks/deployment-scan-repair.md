# Deployment secret-scan repair - 4 December 2026

Operator ran the authorized deployment from normal PowerShell using the reviewed
billing account. Billing, existing service/owner and index-READY checks passed.
Ruff/format/mypy and both clients' type/lint checks passed. Supplied execution
output shows 724 backend tests, 83 web UI tests, 9 web core tests and 48 native
tests passed. Deployment stopped before build on eight directory-scan findings.
No app release was performed by that command.

## Diagnosis

Reran the unchanged gitleaks directory scanner with a redacted JSON report at
`.local/gitleaks-deployment-redacted.json`. All eight findings were generic-api-key
matches in two checksum manifests under the disposable extracted source snapshot:

- `.local/submission/review-source/evidence/audit/backend-source-manifest.json`:
  lines 33, 38, 49, 63.
- `.local/submission/review-source/evidence/audit/remediation-source-manifest.json`:
  lines 46, 51, 66, 86.

All eight flagged lines were verified to be JSON source-path entries with exactly
64 hexadecimal SHA-256 characters. Entries refer to authentication test/source
files and OpenAPI. Confirmed the same entries in the preserved original ZIP.
No secret values were printed. The existing exact root-relative manifest paths
do not apply when those already-reviewed files are nested in an extracted copy.

## Repair and result

Moved only the reproducible `.local/submission/review-source` extraction to a
uniquely named task Temp directory after validating the absolute source and target
paths and confirming the original archive exists. Source directory was not a
reparse point; no overwrites or recursive deletion. Relocation metadata is at
`.local/submission/review-source-relocation.json`.

The 5,199,031-byte original source ZIP and all live source files remain in the
project. No scanner rule, allowlist, deployment gate, application code, credentials
or signing material changed. Do not extract duplicate source archives back inside
the application scan root; scan an extraction from its own root when reviewing it.

`python scripts/project.py security` then exited 0: offline checks zero findings,
directory scan no leaks, git-history scan no leaks. User can rerun the same guarded
deployment command. Existing full test results above are operator evidence, not
a newly run local full verify. Build/release/APK/video remain unconfirmed.
