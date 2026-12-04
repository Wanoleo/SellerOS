# Accessibility startup diagnosis

## User accessibility run: startup failure diagnosed

User normal-terminal run executed1desktop case, failed after30s waiting for
Explore the design;3cases did NOT run. Error snapshot shows only static initial
HTML loader, not a mounted React login screen. Inspected current login/App/main/
startup-loader/index source: selector is correct; React overlay has an1800ms bound,
but this is the index.html fallback before React mounts. Do NOT rename the selector,
increase timeouts or skip the page to hide this failure.

Read saved trace ZIP in place, printing only error messages and sanitized URL paths
(no queries/headers/tokens): React JS deps react.js,react_jsx-dev-runtime.js and
react-dom_client.js each return504 Outdated Optimize Dep. Dependency changes left
the running Vite session/cache out of sync. This is NOT an axe/WCAG violation or a
passing accessibility run. No app/test source change required for this diagnosis.
Existing trace/error-context and user package/lock edits preserved.

Next action: in the terminal already running Vite, user stops that dev server and
runs npm run dev -- --force (from D:\SellerOS\web) to re-optimize dependencies on
the same5173port, then reruns npm run test:a11y -- --workers=1 --max-failures=1 in
another normal terminal. Agent did NOT stop/restart any process, change ports,
delete cache/source/data, approve install scripts or bypass tool restrictions;
user's no-restart constraint remains binding on agent. No all-green/full-release
claim. Actual a11y findings still unavailable; continuing source/policy gaps remain.

## Port5173 restart follow-up

User attempted npm run dev -- --force but original listener still owns5173.
Agent attempted read-only listener/process inspection; session cannot access CIM
resource and netstat exposes no listener. No PID identified; do NOT assume port
free or kill a guessed process. No process stopped/restarted or port changed.
Next user-side read: netstat -ano | findstr LISTENING | findstr :5173. Obtain the
LISTENING PID in their normal terminal, then identify/stop only confirmed SellerOS
Vite process before reoptimization. Existing no-agent-restart constraint remains.
Accessibility still not executed past startup; source selector is correct and
previous trace has504 Outdated Optimize Dep for React modules.
