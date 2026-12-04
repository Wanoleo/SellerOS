# Submission-focused feature continuation - 4 December 2026

## Assignment, scope and ownership

User explicitly requested all PRD features urgently and Gemini when needed;
previously authorized Codex to take over Antigravity clients. Preserved existing
D:\SellerOS worktree/uncommitted files; no subagents, reset, process restart,
commit, push, deploy, cloud resources, credentials, migration or real sends.
Protected specifications and task status were not edited. Read current source,
required project/handoff documents and current strict 50-FR audit before changes.
This is implementation evidence, not release approval or all-PRD completion.

## Implemented source

### Shared Urdu experience and actual activity narration

Added 391 translation entries, converted 412 static JSX text nodes in 63 files,
and 123 accessible attribute/hook edits. Runtime shared dictionary now has 671
keys (261 original plus additions/deduplicated later labels). Both clients use
shared/urdu-data.json through a named JSON import in shared/urdu.ts. Original
web dictionary is preserved in shared/urdu-base.ts; urdu-extra.json records new
translation inputs. Canonical runtime data is urdu-data.json: edit it for new
labels; no automatic input-to-runtime regeneration is installed. web i18n and
native i18n retain existing locale/provider behavior. Display-only optional
useTextCopy/useTextLocale hooks permit standalone EN display tests, while
useI18n still requires its provider. Both TranslatedText components return plain
strings and preserve whitespace, adding no DOM/Text wrappers.

Fixed native Babel/runtime resolution after moving the dictionary outside its
package by using the named JSON import, and corrected standalone text rendering
without silently weakening application context requirements. Bilingual activity
labels describe actual audit actions: queued/running jobs, sales/receipt tool
request/return/denial, Copilot steps, payment holds, approvals and simulated
courier events. They are fixed explanation text, never hidden model reasoning.
Remaining dynamic help/error translations and human Urdu/RTL/device acceptance
mean FR-10.1 is still partial. No professional translation/visual acceptance claim.

### Fixed Gemini observation functions and structured audit I/O

api/llm/gateway.py uses allowlisted extract_receipt_observations and
extract_sales_request function calls when the transport supports them. Exactly
one model function part, fixed name/kind, bounded arguments and schema validation
are required; customer text cannot choose tools/tenant or mutate business state.
Receipt output retains 1024 token cap, other fixed function calls 256. Existing
recorded/fake structured transports remain compatible. Tool request, result and
denial are fenced and audited. Copilot's existing bounded two-turn read-only
function flow remains; deterministic Ops handlers execute guarded actions.
New gateway tests were observed failing on the missing function path, then the
34-case gateway/sales/transport focused suite passed. No live Gemini call made;
no live receipt/chat/audio/tamper accuracy measured.

AuditInput and AuditOutput are strict immutable projections: actor role, human/
agent execution, scoped request fingerprint, output record kind/version/status.
No arbitrary customer/model text, contacts, raw IDs or money are stored in these
summaries. Commerce writes actual committed order/product/job summaries; Firestore
codec reconstructs typed nested objects; legacy events can retain absent fields.
API AuditView, generated contracts and web/native viewers expose the projections
alongside existing actor/time/action/target filtering. New tests failed first on
missing projection types, then 85 related cases passed. Public OpenAPI snapshot:
69 routes / 81 schema types. These privacy projections are not raw payload replay.

### Default-off WhatsApp sandbox adapter source

api/adapters/whatsapp.py implements:
- explicit disabled-by-default sandbox configuration with fixed seller/phone ID;
- bounded signed raw webhook parsing, challenge verification, timestamp freshness,
  exact phone/tenant binding, allowlisted senders and HMAC sender fingerprints;
- no arbitrary media URL fetching, command routing or model-selected tools;
- exact-payload, expiring human approval resolution, fixed allowed recipients;
- fixed Meta Graph destination, bearer transport injection, redirects disabled,
  bounded connect/read/stream/response handling, no retry on ambiguous delivery.

The resolver MUST load a durable human-approved outbox record. No public webhook
route, network send in a Firestore retry transaction, production outbox binding,
real account/number/credential or UI connected-channel claim was added. Contract
checks inject fake/mocked transports and never send real messages. This narrows
FR-8.3 to partial; it is not an active integration.

SPEC-QUESTION: SECURITY requires Firebase on every non-health route, while provider
webhooks require a reviewed callback-auth exception. Do not expose an anonymous
route to bypass this. Durable reviewed outbox integration is also still required.
Reference contracts checked:
https://developers.facebook.com/documentation/business-messaging/whatsapp/overview
https://whatsapp.github.io/WhatsApp-Nodejs-SDK/api-reference/webhooks/start/
(the second is archived reference documentation, not an installed SDK).

### Recorded golden/V1-V5 fallback and payment stability defect

api/demo_variants.py exercises actual receipt jobs, deterministic investigation,
merchant import reinvestigation and allocations using isolated memory fixtures
and recorded typed receipt observations. scripts/seed_demo.py --scenario all
runs golden plus V1-V5, or a named individual case. Output explicitly marks
live_model=false, connected_ui=false, existing_application_changed=false.
No existing Firestore/UI state is populated or cleared. reset_demo.py is only
a fresh-memory convenience entry point: created but NOT executed under the
user's no-reset instruction. This is not a connected application reset kit.
V1 receipts settle sequentially to avoid deliberate superseded versions; this
is not concurrent load proof. V5 uses recorded instruction flags and malicious
chat/model schema rejection, not a live image-injection measurement.

V1 found an actual R9 winner defect, first reproduced by the new failing
api/tests/test_resolution_stability.py: re-investigating an R5/R7 losing claim
held the previously verified R9 winner, despite its exact committed allocation.
PaymentService now preserves only an already VERIFIED winner with confirmed
merchant source, a unique eligible human-backed sender, and the identical single
row/order allocation covering both order total and row amount exactly. Original
R9 gates still control EVERY new verification. The preservation adds no allocation
and grants no human dispatch approval. New ambiguous claims invalidate the
winner again; the regression asserts that too. The 33-case payment/demo suite
passed after repair. Fixture helper/job-state mistakes found during development
were corrected: successful investigation holds intentionally WAITING_HUMAN are
asserted explicitly, not mislabeled SUCCEEDED.

Fixed native connected scenario names: golden_path maps to backend golden;
connected control honestly starts synthetic chats only. The preview-only shared
receipt control is hidden when connected. New test failed before the fix; the
final native suite passed 48 tests. No connected receipt fixtures are invented.

### Accessibility source gate, not an accessibility pass

web/e2e/a11y.spec.ts checks seven preview pages with axe WCAG 2/2.1 A/AA tags,
EN/Urdu, desktop/Pixel 7, direction and horizontal overflow; no axe rules disabled.
Missing axe-core explicitly fails beforeAll, never skips or yields a false pass.
The four test cases were collected only. npm registry was unreachable and offline
cache empty; axe-core is NOT installed or recorded in the lockfile. User was
asked asynchronously to install it in their normal terminal; no reply/install
observed before this checkpoint. Browser/local socket restrictions remain.
No browser, contrast, screen-reader or WCAG AA pass is claimed.

SPEC-QUESTION: configurable amount tolerance in FR-9.3 remains unresolved against
strict exact merchant coverage/allocation. Keep exact money checks. No ineffective
cosmetic setting or unsafe tolerance bypass was introduced.

## Observed verification

Counts overlap: do not add them into a supposed full suite total.

| Check | Observed result and boundary |
|---|---|
| Named broad backend source regression suite | 415 passed, one Starlette/httpx deprecation warning; .local/submission-backend-focused.log. Does not include complete HTTP/Firestore tests. |
| Gateway/sales/transport focused | 34 passed after fixed function path. |
| Audit/payment/job/codec focused | 85 passed after typed projection changes. |
| Payment stability/demo focused | 33 passed after failing regression. |
| Final channels + test_demo_variants + test_resolution_stability | 18 passed, exit 0, includes mocked Meta transport contract. |
| project.py lint | Ruff clean; 233 files formatted; mypy clean in 215 source files, exit 0. |
| Web verify | 81 UI tests / 19 files + 9 core, contracts/type/lint/build passed. Bundle ~641 kB warning remains. .local/submission-web-verify.log. |
| Native verify | 48 tests / 13 suites, types/lint passed. .local/submission-native-verify.log. No APK/device proof. |
| seed_demo.py --scenario all | Exit 0; golden + V1-V5 passed in isolated memory; recorded/fake extraction, not live Gemini. |
| project.py eval | Exit 0, synthetic rules/ledger 60/60, duplicate precision/recall 1.0, incorrect verifications 0. No AI/real-world accuracy inference. |
| project.py e2e-golden | Exit 0, fixture driver twice: 3 orders, 2 verified, 1 held, 2 allocations, 2 simulated shipments. No browser/live model. |
| private sales-context integration -k memory | Exit 0, 5 passed, 5 deselected. Firestore cases not executed. |
| project.py security, final source | Exit 0: offline findings 0; directory and git-history gitleaks no leaks. External dependency scanners separate. |
| Playwright a11y --list | Four cases collected, NOT executed/passed. Missing axe-core remains a blocker. |
| Canonical verify / complete HTTP / Firestore / browser | NOT passed. Previously stalled Windows asyncio/socketpair and emulator startup; missing results are not passes. No repeated claim of success. |
| Live model / voice / real devices / new APK / staging / release | NOT performed or established by this batch. |

## PRD and remaining submission work

Updated strict audit has exactly all 50 unique FR IDs, matching PRD: 46 S / 4 P /
0 O. S means source exists, not release-ready. Partial: FR-8.3 real sandbox
integration wiring, FR-9.3 amount tolerance specification, FR-10.1 complete
localization acceptance, FR-10.3 accessibility acceptance. Full live-model corpus,
HTTP/Firestore/browser/device execution, migration/privacy/restore/independent
security review, sustained API load, new APK, current deployed smoke, demo video,
credits/registration/public repo/submission evidence and human review remain.
No claims that these were done; do not submit as a certified production release.

README, SIMULATIONS, DEMO_SCRIPT, strict PRD audit, full-feature tracker,
ANTIGRAVITY_API_READY, CURRENT_WORK and PROGRESS were refreshed for continuation.
Run scripts/account_handoff.py after final notes to refresh the same-computer
account-switch index. Source remains in this uncommitted/untracked worktree.

Final continuity check: test_account_handoff.py passed1, exit0; seed_demo.py
--scenario all rerun exit0 with allsix scenarios passing in isolated memory.
No existing application state changed.
