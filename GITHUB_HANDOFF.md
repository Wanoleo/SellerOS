# GitHub handoff for Wania

This ZIP contains the current SellerOS source snapshot from 4 December 2026,
including implementation files that were not committed in the original checkout.
It contains backend, web, mobile, tests, specifications and project evidence.

## Push using an existing repository

1. Extract the ZIP. The source is inside the `SellerOS` folder.
2. Clone `https://github.com/Wanoleo/SellerOS` into a separate, clean folder, or
   use an up-to-date clean clone. Keep your existing work backed up separately.
3. Create a branch, for example `submission-source-20261204`.
4. Copy the contents of the extracted `SellerOS` folder into that clone,
   including `.github`, `.gitignore`, `.gitleaks.toml`, `.dockerignore` and
   `.gcloudignore`. Do not copy any `.git` folder from another checkout.
5. Review the changes in GitHub Desktop or with `git status` and `git diff`.
   Stage the source, commit, and push the branch. Open a pull request and merge
   it into the intended submission branch after review. Do not force-push.
6. Confirm GitHub displays `api`, `web`, `mobile`, `shared`, `scripts`, `docs`,
   the lockfiles and README. Check organizer access to the repository.

Example commands, run in the destination clone after copying the source:

```powershell
git switch -c submission-source-20261204
git status --short
git diff --stat
git add .
git diff --cached --stat
git commit -m "Add SellerOS implementation and submission documentation"
git push -u origin submission-source-20261204
```

If the branch name already exists, choose a new name. Preserve repository history.
No commit, push or merge was performed while preparing this archive.

## What is intentionally excluded

Git history, installed dependencies, virtual environments, caches, generated
web bundles, local SDKs, APKs, previous ZIPs, machine-specific environment files,
private signing keys and credentials. `.env.example` templates are included.
Reinstall dependencies using README instructions. Android signing keys must be
shared privately with the owner if an update using the existing signature is needed.

## Deployed application

- Web: https://calcium-petal-480717-v4.web.app
- API: https://selleros-api-179372533510.asia-south1.run.app
- Owner confirmed web sign-in and connected dashboard work.

Pushing source does not redeploy these services. Do not run cloud deployment
scripts simply to publish source. See `evidence/submission/SUBMISSION.md` for
prototype limits and pending actual video/device acceptance.

## Verification context

The deployment run passed 724 backend tests, 83 web UI tests, 9 web core tests,
48 mobile tests, lint/types and secret scans. The later signed APK build also
passed its mobile checks. Packaging does not constitute a fresh full test run.
The demo video still needs to be recorded and submitted.
