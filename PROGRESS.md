# SellerOS — Build Progress Log

Append-only. The build loop adds one entry per iteration. Never rewrite history here.

Entry format:

```
## T-xxx — title — YYYY-MM-DD HH:MM
- Changed: ...
- Files: ...
- Decisions: DECISION: ... (if any)
- Questions: SPEC-QUESTION: ... (if any)
- Dependencies added: name, reason (if any)
- Follow-ups: ...
```

Special lines the loop and humans search for: `ATTEMPT n FAILED`, `DECISION:`, `SPEC-QUESTION:`, `AUDIT:`.

---

## Project start — 2026-11-28
- Specification pack created: AGENTS.md, docs/PRD.md, docs/ARCHITECTURE.md, docs/SECURITY.md, docs/MVP.md, docs/LOOP.md,
  docs/LOOP_PROMPT.md, docs/AUDIT_PROMPT.md, tasks/BACKLOG.md, scripts/iteration.py.
- Next: T-001 (repo scaffold). Human tasks T-008 and T-009 should be done in parallel (registration deadline Tue 1 Dec).

## Specification revision v2 — 2026-11-28
- Agent-neutral iteration contract, independent task branches, additional release and security gates.
- Corrected manual override: no verification without evidence and allocation.
- Full PRD retained as roadmap; mandatory demo scope distinguished from real-user release.
- No implementation tasks completed; all cloud resources and validation pending.

## V2.1 — 2026-11-29
- All 59 actual implementation tasks remain unchecked. Experiment separate; reported E-001–005 passed, E-006 incomplete.
- Next T-001, owner A. Human credit/registration and authorized setup separately.
- Use tasks/PLAN.json and per-task evidence; coordinator owns merged progress.
