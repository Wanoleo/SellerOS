# Worker deployment: Firestore index readiness

User's first hosted worker execution exited with `database_unavailable` after
build eb8a39e4-8704-4610-be41-90e44fb924f7. That code alone cannot distinguish
missing indexes, denied database access, and transient availability problems.

Audit found the operator deployment script omitted an index deployment/readiness
gate. The due-job queries require status/next_attempt and status/lease_until
composites; reservation expiry also requires the composite in the manifest.
The definitions already exist; no query or backend-image change was needed.

Added a read-only preflight that compares manifest definitions to deployed
collection scopes, fields, directions, and READY state, ignoring the implicit
__name__ field. It stops before build/deploy and provides the index-only repair
command. It never creates or deletes indexes itself. Existing build can be reused.

Validation: five offline PowerShell cases pass: ready indexes with implicit name,
missing indexes, building index, wrong scope, and wrong field. PowerShell parser
checks cover all changed scripts. No cloud commands or credentials used here.
Hosted cause and repair remain pending operator output. Mobile untouched.

Operator follow-up: all five indexes became READY, reused build passed worker
execution selleros-worker-d29c8, Scheduler was created/enabled, and API revision
selleros-api-00004-4ln received all traffic. The final local health request failed
DNS resolution for the pre-deployment hashed status.url. Updated the script to
check the project-number service endpoint printed by Cloud Run and distinguish
completed deployment from failed health verification. Direct health and scheduled
execution/real model smoke tests remain pending. No further cloud changes here.
