# SellerOS specification pack V2.1
Requirements and development tooling, not a finished app. For a three-person team and any coding agent. Python 3.14 / Node 24 / Firestore / Gemini / React / FastAPI. No mandatory Make, Bash, Docker or WSL.

1. Extract into a new folder; create actual private SellerOS repository (not SellerOS-Environment-Test). Commit this pack, invite teammates, set branch protection where available.
2. Read AGENTS.md, docs/INDEX.md, docs/COLLABORATION.md. Assign A/B/C and issues; A owns T-001 first. Human registration and authorized cloud setup run separately.
3. Give your agent docs/START_AGENT.md once with assigned lane/task. From repo root run `python scripts/iteration.py --ready A` (after fetching origin/main), then `python scripts/iteration.py T-001` on task/T-001. T-001 builds project.py and the verification baseline; independent review required for bootstrap.
4. Follow docs/LOOP.md for verify/commit, PR and handover. No implementation tasks completed in this pack. See CHANGELOG.md for evidence and limitations. No paid cloud provisioning. Credit eligibility unresolved (docs/CREDITS.md).
