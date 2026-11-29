# Requirement-to-evidence map
| Requirement | Existing tasks | Additional gate |
|---|---|---|
| FR-1 sales | T-023–026,031 | agent tool abuse tests |
| FR-2 trust | T-010–022,048,049 | zero incorrect approvals; owner reconsideration |
| FR-3 graph | T-019,041 | tenant filters and bounded graph |
| FR-4 inventory | T-024,025,035,048 | transactional stock |
| FR-5 fulfillment | T-021,036 | dispatch guard, outbox |
| FR-6 copilot | T-037–039,043 | read-only tool tests |
| FR-7 dashboard/audit | T-027,040,050 | UI states and audit evidence |
| FR-8 channels | T-026,031–034,045 | simulation label, webhook verification if enabled |
| FR-9 accounts | T-004,006,023,042 | cross-tenant suite |
| FR-10 localization | T-003,044 | MVP keyboard/RTL checks even if full translation deferred |
| SEC-* | T-006,007,030,047,051 | T-057 independent audit & CI |
| Availability/performance | T-048,050 | T-058 load and recovery |
| Deployment/submission | T-008,009,029,052–056 | T-059 release review |
This is a planning map; reviewer fills exact test paths and results per task, never mark requirements passed from this table.
