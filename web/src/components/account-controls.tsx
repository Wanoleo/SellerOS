import { useState, type FormEvent } from "react";
import { useSession } from "../lib/session";
import { useLanguage } from "../lib/i18n";
import { useOnline } from "../lib/online";
import { errorMessage } from "../lib/api";
import { reauthenticate } from "../lib/auth";
import { Button } from "./ui/button";

type Policy = { version: number; evidence_days: number; chat_days: number };
type Member = { id: string; role: "owner" | "staff" | null; version: number };
type ExportPage = {
  collection: string;
  items: unknown[];
  next_cursor: string | null;
};
type Erasure = { id: string; phase: string; version: number };
const collections = [
  "products",
  "orders",
  "customers",
  "conversations",
  "messages",
  "payment_claims",
  "statement_rows",
  "statement_imports",
  "allocations",
  "approvals",
  "evidence",
  "voice_assets",
  "audit_log",
  "evidence_nodes",
  "evidence_edges",
  "drafts",
  "outbox",
  "investigations",
  "statement_proposals",
  "receipt_submissions",
  "shipments",
];

function AccountControlsBody() {
  const { session } = useSession();
  const { t } = useLanguage();
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [memberCursor, setMemberCursor] = useState<string | null>(null);
  const [page, setPage] = useState<ExportPage | null>(null);
  const [collection, setCollection] = useState("orders");
  const [conversation, setConversation] = useState("");
  const [erasure, setErasure] = useState<Erasure | null>(null);
  const disabled = busy || !online || !session?.api || !!session.preview;
  async function run(action: () => Promise<void>) {
    if (disabled) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  async function exportPage(cursor?: string | null) {
    const query = new URLSearchParams({ collection, limit: "50" });
    if (cursor) query.set("cursor", cursor);
    if (collection === "messages") query.set("conversation_id", conversation);
    setPage(
      await session!.api!.request<ExportPage>(`/privacy/export?${query}`),
    );
  }
  async function loadMembers(cursor?: string | null) {
    const values = await session!.api!.request<Member[]>(
      `/members?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    );
    setMembers(values);
    setMemberCursor(values.length === 50 ? (values[49]?.id ?? null) : null);
  }
  function download() {
    if (!page) return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(page, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `selleros-${page.collection}-page.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <>
      <section
        className="surface detail-section"
        aria-labelledby="privacy-title"
      >
        <h2 id="privacy-title">{t("Privacy and account data")}</h2>
        <p>
          {t(
            "SellerOS processes customer contacts, chats and payment evidence for order handling. AI receives minimized content. Evidence is private; payment decisions use merchant records. Simulated channels do not contact customers.",
          )}
        </p>
        <p className="muted">
          {t(
            "Use synthetic data for this prototype. Real-user consent, provider settings, retention and backup policies require owner review. Exported files may contain personal data; keep them private. Contact your workspace owner for privacy requests.",
          )}
        </p>
        <p>
          {t(
            "These controls require a recently signed-in owner. Erasure remains disabled unless the server has explicitly enabled the reviewed workflow.",
          )}
        </p>
        <form
          className="form-stack"
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();
            const form = event.currentTarget;
            const password = String(new FormData(form).get("password") ?? "");
            form.reset();
            void run(async () => {
              await reauthenticate(password);
              setNotice(
                t("Identity confirmed. You can now use owner controls."),
              );
            });
          }}
        >
          <label>
            {t("Confirm your password")}
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              maxLength={256}
            />
          </label>
          <Button disabled={disabled}>{t("Confirm identity")}</Button>
        </form>
        <Button
          variant="outline"
          disabled={disabled}
          onClick={() =>
            void run(async () =>
              setPolicy(await session!.api!.request<Policy>("/privacy/policy")),
            )
          }
        >
          {t("Load retention policy")}
        </Button>
        {policy && (
          <form
            key={policy.version}
            className="form-stack"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void run(async () => {
                setPolicy(
                  await session!.api!.request<Policy>("/privacy/policy", {
                    method: "PUT",
                    body: {
                      expected_version: policy.version,
                      evidence_days: Number(form.get("evidence_days")),
                      chat_days: Number(form.get("chat_days")),
                    },
                  }),
                );
                setNotice(t("Data retention policy updated."));
              });
            }}
          >
            <label>
              {t("Evidence retention (days)")}
              <input
                name="evidence_days"
                type="number"
                min={1}
                max={365}
                step={1}
                defaultValue={policy.evidence_days}
                required
              />
            </label>
            <label>
              {t("Chat retention (days)")}
              <input
                name="chat_days"
                type="number"
                min={1}
                max={365}
                step={1}
                defaultValue={policy.chat_days}
                required
              />
            </label>
            <label>
              <input type="checkbox" required />{" "}
              {t("Confirm this seller policy change")}
            </label>
            <Button disabled={disabled}>{t("Save retention policy")}</Button>
          </form>
        )}
        <h3>{t("Export a private data page")}</h3>
        <label>
          {t("Data collection")}
          <select
            value={collection}
            onChange={(e) => {
              setCollection(e.target.value);
              setPage(null);
            }}
          >
            {collections.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        {collection === "messages" && (
          <label>
            {t("Conversation ID")}
            <input
              value={conversation}
              onChange={(e) => {
                setConversation(e.target.value);
                setPage(null);
              }}
              maxLength={128}
            />
          </label>
        )}
        <Button
          disabled={disabled || (collection === "messages" && !conversation)}
          onClick={() => void run(() => exportPage())}
        >
          {t("Load export page")}
        </Button>
        {page && (
          <div>
            <p role="status">
              {t("Records in this page")}: {page.items.length}.{" "}
              {page.next_cursor
                ? t("More pages remain. Export each page separately.")
                : t("This is the last page for this collection.")}
            </p>
            <Button variant="outline" disabled={busy} onClick={download}>
              {t("Download private JSON page")}
            </Button>
            <Button
              variant="outline"
              disabled={disabled || !page.next_cursor}
              onClick={() => void run(() => exportPage(page.next_cursor))}
            >
              {t("Next export page")}
            </Button>
            <Button variant="ghost" onClick={() => setPage(null)}>
              {t("Clear private export")}
            </Button>
          </div>
        )}
        <h3>{t("Request workspace erasure")}</h3>
        <form
          className="form-stack"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const reason = String(new FormData(form).get("reason"));
            void run(async () => {
              setErasure(
                await session!.api!.request<Erasure>("/privacy/erasure", {
                  method: "POST",
                  body: { confirm: true, reason },
                }),
              );
              setPage(null);
              form.reset();
            });
          }}
        >
          <label>
            {t("Reason for erasure")}
            <textarea name="reason" required maxLength={1000} />
          </label>
          <label>
            <input type="checkbox" required />{" "}
            {t(
              "I understand this requests deletion of this workspace and may revoke access. Backups follow the reviewed retention policy.",
            )}
          </label>
          <Button variant="danger" disabled={disabled || !!erasure}>
            {t("Request erasure")}
          </Button>
        </form>
        {erasure && (
          <div role="status">
            <p>
              {t("Erasure request")}: {erasure.id}. {t("Phase")}:{" "}
              {erasure.phase}
            </p>
            <Button
              variant="outline"
              disabled={disabled}
              onClick={() =>
                void run(async () =>
                  setErasure(
                    await session!.api!.request<Erasure>(
                      `/privacy/erasure/${erasure.id}`,
                    ),
                  ),
                )
              }
            >
              {t("Refresh erasure status")}
            </Button>
            <Button
              variant="danger"
              disabled={disabled || erasure.phase === "complete"}
              onClick={() =>
                void run(async () =>
                  setErasure(
                    await session!.api!.request<Erasure>(
                      `/privacy/erasure/${erasure.id}/advance`,
                      {
                        method: "POST",
                        body: { expected_version: erasure.version },
                      },
                    ),
                  ),
                )
              }
            >
              {t("Continue requested erasure")}
            </Button>
          </div>
        )}
      </section>
      <section className="surface detail-section" aria-labelledby="staff-title">
        <h2 id="staff-title">{t("Staff access")}</h2>
        <p>
          {t(
            "Add an existing Firebase user by UID. This grants staff access to this workspace only; it does not create an account or send an invitation. Owner transfer requires separate review.",
          )}
        </p>
        <Button
          variant="outline"
          disabled={disabled}
          onClick={() => void run(() => loadMembers())}
        >
          {t("Load workspace members")}
        </Button>
        <ul>
          {members.map((member) => (
            <li key={member.id}>
              <span>
                {member.id} —{" "}
                {member.role
                  ? t(member.role === "owner" ? "Owner" : "Staff")
                  : t("Revoked")}
              </span>
              {member.role !== "owner" && (
                <Button
                  variant="outline"
                  disabled={disabled}
                  onClick={() =>
                    void run(async () => {
                      await session!.api!.request(
                        `/members/${encodeURIComponent(member.id)}`,
                        {
                          method: "PUT",
                          body: {
                            expected_version: member.version,
                            role: member.role ? null : "staff",
                          },
                        },
                      );
                      await loadMembers();
                    })
                  }
                >
                  {t(
                    member.role
                      ? "Revoke staff access"
                      : "Restore staff access",
                  )}
                </Button>
              )}
            </li>
          ))}
        </ul>
        <Button
          variant="ghost"
          disabled={disabled || !memberCursor}
          onClick={() => void run(() => loadMembers(memberCursor))}
        >
          {t("Next members page")}
        </Button>
        <form
          className="form-stack"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const uid = String(new FormData(form).get("uid")).trim();
            void run(async () => {
              await session!.api!.request(
                `/members/${encodeURIComponent(uid)}`,
                { method: "PUT", body: { expected_version: 0, role: "staff" } },
              );
              form.reset();
              await loadMembers();
              setNotice(t("Staff access granted."));
            });
          }}
        >
          <label>
            {t("Existing user UID")}
            <input name="uid" required maxLength={128} autoComplete="off" />
          </label>
          <label>
            <input type="checkbox" required />{" "}
            {t(
              "I confirm this user should have staff access to this workspace.",
            )}
          </label>
          <Button disabled={disabled}>{t("Grant staff access")}</Button>
        </form>
      </section>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </>
  );
}

export function AccountControls() {
  const { session } = useSession();
  return (
    <AccountControlsBody
      key={`${session?.seller}:${session?.uid}:${session?.preview}`}
    />
  );
}
