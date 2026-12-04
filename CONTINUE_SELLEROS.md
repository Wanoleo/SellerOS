# Continue SellerOS after switching accounts

The project files and task notes on this computer provide continuity. Account
switching is manual; chat memory, login, permissions and usage limits do not move.

## Before switching

Double-click `SAVE_HANDOFF.cmd`, or run:

```powershell
.\.venv\Scripts\python.exe scripts/account_handoff.py
```

Optional: keep a terminal open to refresh workspace metadata every minute:

Double-click `START_HANDOFF_WATCHER.cmd`, or run:

```powershell
.\.venv\Scripts\python.exe scripts/account_handoff.py --watch 60
```

The watcher cannot detect an account limit or recover unrecorded conversation
decisions. It reads git metadata and evidence filenames, without copying source,
secrets, environment variables or raw logs. This is not a source backup.

## In the new account

Open the same `D:\SellerOS` workspace in Codex/Work Mode and enable its local
workspace access. Paste `.local/handoff/PASTE_IN_NEW_ACCOUNT.txt`. A browser-only
chat without access to this computer cannot continue editing these local files.
Keep this workspace intact: most implementation files are currently untracked
and will not be recovered by cloning the remote repository.

## Instructions for the continuing agent

Follow the `AGENTS.md` read order and `docs/INDEX.md`. Read
`evidence/handoff/CURRENT_WORK.md`, `.local/handoff/LATEST.md` and recent task
evidence. Inspect the actual git status and source; checkpoint timestamps and old
test passes do not establish current correctness. Continue the existing assigned
scope. The user explicitly transferred web/native ownership to Codex; the old
Antigravity-exclusive split is historical. Preserve all of its existing work and
use the current ownership recorded in `evidence/handoff/CURRENT_WORK.md`.

Preserve all uncommitted work. No reset/clean, commits, pushes, deployments,
credentials or automatic account actions. All payment and dispatch invariants
remain mandatory. Never infer success from lost command output.

Before ending a work batch, update `CURRENT_WORK.md` with completed changes,
exact checks/results, pending work and blockers; update normal task evidence and
`PROGRESS.md`, then run `scripts/account_handoff.py`. This keeps decisions useful
even if the account becomes unavailable unexpectedly. Automatic metadata refresh
does not update the semantic task notes.
