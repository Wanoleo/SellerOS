# Third backend audit - 2 December 2026

User assignment: re-audit again; continue after local connection recovery.

Reproduced five failures across six new unit scenarios before fixes: late image
and voice upload after retention, unconfigured-handler job expiry, transient
storage failure recovery, and conversation-link audit hash coverage. Integrity
failure rejection remained passing. Emulator tests exposed missing GCS generation
precondition behavior; the storage adapter now guards the supported local mode.

DECISION: routine retention replaces live private payloads with zero-byte barriers
before deleting metadata. Create-only writes cannot recreate retired bytes. Tenant
offboarding removes markers; provider history and distributed writer drain still
require production verification with erasure disabled until those gates pass.

DECISION: Firebase emulator adapter serializes writes across in-process instances
and checks existing size/content; one local API process is supported. Production
continues to use GCS server-side creation preconditions, not a process-local lock.

DECISION: overdue queued/running jobs expire even without a configured handler.
Live jobs without handlers remain queued, without consuming execution attempts.
Transient storage_unavailable errors use the existing bounded retry budget;
invalid_storage and other integrity failures remain permanent failures.

DECISION: stage order/conversation graph links before taking order action hashes.
Regression checks inspect the delta after the whole transaction callback too.

Final functional verification: 431 unit/API and 77 integration cases passed;
Ruff/format/strict mypy passed; twenty reliability runs each passed eight cases;
both backend golden runs and 60/60 synthetic rule cases passed. Dependency and
secret-scan results and source hashes are in the third-audit report.

No commit, push, cloud deployment, real credentials or real customer data used.
