# Financial identifier redaction and voice date repair - 4 December 2026

Continued the user-assigned backend/full-feature work, preserving all uncommitted
files and Antigravity client ownership. No model/network provider call, credentials,
commit, push, migration execution or deployment.

## Reproduced defects and fixes

- Compact IBANs could reach copilot questions, customer sales text, stored
  preferences supplied to sales, and product names in the sales catalog prompt.
- Merchant IBAN redaction could greedily swallow a following `Credited` word.
- Seller voice transcript redaction erased explicit ISO report dates and retained
  compact IBANs. The corrected question still requires seller review/confirmation;
  transcription does not ask the copilot or enter a customer sales conversation.

Tests first: seven gateway regressions failed before the change; a separate
voice-worker regression then failed with both dates replaced by `[redacted]`.
Added shared textual minimization in `api/security/redaction.py`, used by sales,
advisory and seller-voice completion. It handles supported compact/separated
Pakistan IBAN forms, compact international forms, emails, long phone/account/CNIC
numbers and Unicode decimal scripts. Exact Pakistan account length avoids eating
subsequent report words. Question dates are preserved without user-collidable
placeholder tokens. Existing merchant reference/ISO-time protection remains.

This is deterministic pattern minimization, not a universal PII detector. It does
not redact receipt pixels or audio waveforms and does not establish real-user
provider/privacy acceptance. New sealed seller-voice transcripts and minimized
advisory inputs retain existing authorization, encryption and audit paths.

## Observed checks

```powershell
.\.venv\Scripts\python.exe -m pytest api/tests/test_advisory_gateway.py api/tests/test_sales_gateway.py api/tests/test_sales_context.py api/tests/test_business_advisory.py api/tests/test_sales.py api/tests/test_copilot_ranges.py api/tests/test_copilot_voice.py api/tests/test_voice.py -k 'not voice_http' -q
```

**74 passed, 1 deselected**, exit 0. The HTTP test was explicitly excluded from
this targeted service suite after the unfiltered command stalled in its TestClient
call and was interrupted. It is NOT passed; the full HTTP gate remains blocked
by the previously captured Windows socketpair/accept issue. No gate was weakened.

Backend lint/types **passed**, exit 0 (198 source files). Initial strict mypy
re-export and import-order errors were corrected; public helper name and contracts
remain unchanged.

`npm.cmd run verify` in `web`: failed, exit 1. Schema equality passed, TypeScript
failed at `src/test/client-interactions.test.tsx:262`, where the fixture declares
`channel: whatsapp` against the established `simulator` type. Antigravity owns
this file; no fixture or contract widening applied. Remaining web stages did not
run.

`npm.cmd run verify` in `mobile`: **failed**, exit 1. TypeScript and eslint passed;
Jest reported **3 failed, 39 passed**, 1 failed/9 passed suites. Failures are in
`__tests__/clientInteractions.test.tsx`, involving VoiceIntake lifecycle/cache
cases with `listener.remove()` reading an undefined listener during cleanup
(`src/components/VoiceIntake.tsx:140`). An act warning also occurred. These are
client-owned tests/components; no client edit or device-success claim.

Full baseline/emulator, client handback, actual model/device acceptance and fresh
APK/release gates remain outstanding. See CURRENT_WORK.md and prior task evidence.
