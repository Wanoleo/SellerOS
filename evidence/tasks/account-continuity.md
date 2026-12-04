# Local account continuity - 4 December 2026

User explicitly requested a way to switch accounts at a usage limit and continue
the same local work. This authorizes this small local tooling task. No account
automation, authentication changes, limit detection or cloud actions implemented.

Implemented `scripts/account_handoff.py`, `SAVE_HANDOFF.cmd`, optional
`START_HANDOFF_WATCHER.cmd`, `CONTINUE_SELLEROS.md` and a maintained semantic
checkpoint at `evidence/handoff/CURRENT_WORK.md`. Generated metadata and paste
prompt are under ignored `.local/handoff/`. Source remains in the same workspace;
the checkpoint is explicitly not a backup, source export or chat-history export.

Each save captures timestamp, workspace, git branch/HEAD, changed paths and recent
task-evidence paths. It collects no file bodies, diffs, environment, credentials or
raw log contents and makes no git mutations. Atomic file replacement avoids
partial checkpoint text. Watch mode refreshes metadata while its terminal is
running; it cannot infer new task decisions. Agents maintain semantic notes.

Validation:
- Targeted ruff check and mypy: passed.
- `pytest api/tests/test_account_handoff.py -q`: 1 passed. Uses a temporary git
  repo and verifies no source/secret content copied, original work preserved,
  refresh works and no commit is created.
- Real checkpoint generated successfully in the current SellerOS worktree.
- Earlier broader backend verify remains blocked on localhost socket creation;
  this task does not claim a newly passed full backend gate.

New-account resume prompt directs the agent through AGENTS.md, current work,
actual source/status and exclusive Antigravity boundaries. The new account must
have its own workspace access. No running watcher or account switch is claimed.
