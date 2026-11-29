# Defense in depth / release security
No system is guaranteed threat-free. Treat all boundaries as hostile. Follow SECURITY.md controls plus the following release gates.

| Risk | Required defense and test |
|---|---|
| Broken access control | deny by default, tenant+role on every object; two-tenant negative tests all routes and storage |
| XSS / injection | React escaped text, no raw HTML; sanitize any approved rich text, CSP, no eval; schema validation and parameterized queries if SQL introduced; Firestore operator/path injection tests |
| CSRF/CORS | bearer auth, strict allowed origins, no wildcard credentials; if cookies introduced SameSite Secure HttpOnly + CSRF token |
| SSRF | no arbitrary URL fetch, fixed allowed integration destinations; block redirects/private and metadata IPs if fetching ever added |
| Upload abuse | magic bytes, allowed image/audio/CSV types, size and decoded dimension limits, quarantine/re-encode, no executable SVG/HTML/archive, CSV formula neutralization on export |
| Credential theft | Secret Manager, individual IAM, short-lived tokens, rotation, gitleaks full history, no keys in browser bundles/logs |
| Supply chain | lockfiles, pinned CI actions to reviewed SHA, dependency/SBOM/container scans; review new packages, non-root image |
| DoS / abuse | per-tenant/user/IP limits, request size, concurrency caps, bounded queries, timeouts, backpressure; test 429/503 and recovery |
| Prompt/tool injection | AGENT_RUNTIME controls; no direct mutation, no arbitrary tools; adversarial tests |
| Fraud / race | immutable audit events, transactional allocation and reservations, replay tests, no screenshot-only verification |
| CI poisoning | least privilege workflow token, no secrets on fork PR, no privileged execution of untrusted PR code, independent review of gate changes |

Release blocks: any unresolved critical/high finding, cross-tenant leak, incorrect payment verification, unauthorized dispatch, exposed secret, broken rollback or mandatory failing test. Medium findings require named owner and documented mitigation/expiry. Low findings tracked. Never silence scanners or delete tests to pass. Security audit must identify commit and evidence, not just PASS counts. Real data prohibited until privacy and operations gates pass. No production scanning without owner authorization; test isolated environments.
