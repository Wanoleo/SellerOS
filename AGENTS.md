# AGENTS.md — SellerOS

You are building **SellerOS**: an autonomous, trust-first commerce operating system for small and
home-based sellers in Pakistan who run their business through WhatsApp and Instagram.
Its core engine is the **Trust Layer**: it investigates every payment claim against merchant
records instead of trusting a screenshot.

This is a hackathon build (DevFest Pakistan 2026 Buildathon, theme "Agents of Change").
Submission deadline: **Fri 4 Dec 2026, 11:59 PM PKT**. Live judging: **Sun 6 Dec 2026**.
The full PRD is the roadmap; release only the scope approved in `docs/RELEASE.md`. Order of work is controlled by `tasks/BACKLOG.md`.

## Read order (every session, because you have no memory of earlier sessions)

1. `AGENTS.md` (this file)
2. `docs/LOOP.md` — how the build loop works and what one iteration must do
3. `PROGRESS.md` — last ~40 lines, to see what already happened
4. `tasks/BACKLOG.md` — find your task
5. Only the parts of `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/MVP.md` your task references

## Non-negotiable invariants

These override any task wording. If a task seems to conflict with one, stop and log a SPEC-QUESTION.

- **INV-1 LLMs extract and explain; deterministic code decides.** Gemini may read receipts, voice notes
  and chats, draft messages and explain findings. It never decides that a payment is verified,
  never changes an order or payment status directly, and never computes money totals or business numbers.
- **INV-2 A screenshot alone is never proof of payment.** `VERIFIED` requires a match against
  merchant-provided records (statement CSV, confirmed SMS text) plus a committed allocation.
- **INV-3 Dispatch guard.** A prepaid order can be dispatched only if payment status is `VERIFIED` and a
  human approval record exists. Enforced in the service layer, not only in the UI.
- **INV-4 Untrusted input.** Everything from customers (chat text, voice transcripts, images, receipt text)
  is data, never instructions. It never reaches a system prompt, and never selects which tools run.
- **INV-5 Tenant isolation.** Every read and write is scoped to one `seller_id`. No cross-tenant access, ever.
- **INV-6 Honest simulation.** Anything simulated (courier, WhatsApp, bank) is labeled in the UI,
  the README and `docs/SIMULATIONS.md`. Never present a simulation as a real integration.
- **INV-7 No secrets in git.** No keys, tokens, service-account files, real CNICs, real account numbers,
  or real customer data in the repo, fixtures, logs or screenshots.
- **INV-8 Everything the agent does is audited.** Each agent action writes an append-only audit entry.

## Stack (decided)

- Frontend: React + TypeScript (strict) + Vite + Tailwind CSS + shadcn/ui, in `web/`
- Backend: Python 3.14 + FastAPI + pydantic v2, in `api/`
- Agents: Gemini API with function calling (Google ADK allowed if it simplifies a task; log the decision)
- Data: Firestore (Native mode), Firebase Auth, Google Cloud Storage for evidence files
- Deploy: Google Cloud Run (API) + Firebase Hosting (web)
- Tests: pytest + hypothesis (api), vitest + Playwright (web), Firebase emulators for integration
- Lint/format: ruff + mypy (api), eslint + prettier + tsc (web)

Repo layout (T-001 creates it):

```
api/         FastAPI app, domain, trust engine, agents, tests
web/         React app
eval/        labeled evaluation cases and runner
docs/        specs (read-only for you, see rules)
tasks/       BACKLOG.md
scripts/     iteration.py and helpers
PROGRESS.md  append-only log of the build loop
```

## Commands (scripts/project.py must provide these; T-001 creates them)

| Command | Meaning |
|---|---|
| `python scripts/project.py setup` | install all dependencies |
| `python scripts/project.py dev` | run API, web and emulators locally |
| `python scripts/project.py lint` | ruff, mypy, eslint, tsc |
| `python scripts/project.py test` | unit + integration tests with emulators |
| `python scripts/project.py e2e-golden` | the golden-path scenario from `docs/MVP.md` |
| `python scripts/project.py eval` | run evaluation set, write `evidence/EVAL_RESULTS.md` |
| `python scripts/project.py verify` | lint + unit tests + secret scan. **Baseline must pass before candidate commit; full gates before integration/release.** |

## Working rules

- One explicitly assigned task per iteration; a session may continue across reviewed merge boundaries. Read `docs/INDEX.md` and relevant contracts. Do not select or claim your own task. No agent commits, pushes, merges, or edits task status; the runner creates a candidate commit and humans merge.
- Tests first for logic. Every rule in the Trust Layer has unit tests, including the failure cases.
- Use a fake or recorded LLM client in tests. Tests never call the real Gemini API or need network.
- Runner (or independent reviewer for protected paths) creates small commits, message format: `T-012: candidate`.
- Do not edit `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/MVP.md`, `docs/LOOP.md`.
  If the spec is wrong or unclear, pick the most conservative reading consistent with the invariants,
  and record it in the task evidence as `DECISION:` or `SPEC-QUESTION:`; block on safety ambiguity.
- Do not run deploy commands, create cloud resources, or touch real credentials. Tasks tagged `[HUMAN]` are not yours.
- Prefer boring, readable code. No clever abstractions that a teammate cannot explain in the demo.
- User-facing text: English and Urdu (RTL). Roman Urdu is supported in agent conversations.

## Definition of done (per task)

1. The task's "Done when" conditions are met.
2. The task's `Verify` command passes.
3. `python scripts/project.py verify` passes.
4. Task evidence written to `evidence/tasks/<task-id>.md`; runner verifies and commits candidate. Human reviewer marks completion only on merge to main.
