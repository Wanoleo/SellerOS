import { useState } from "react";
import { Link } from "react-router-dom";
import type { ConversationView, OrderView } from "../lib/contracts";
import { useSession } from "../lib/session";
import { useLanguage } from "../lib/i18n";
import { errorMessage } from "../lib/api";
import { Button } from "./ui/button";

type Demo = {
  simulated: true;
  nonce: string;
  scenario: string;
  product_id: string;
  statement_import_id: string;
  note: string;
  late_statement_csv: string;
  conversations: {
    name: string;
    customer_id: string;
    conversation_id: string;
    run_id: string;
  }[];
  receipts: { name: string; png_base64: string; reference: string }[];
};
function DemoWorkbenchBody() {
  const { session } = useSession();
  const { t } = useLanguage();
  const [scenario, setScenario] = useState("golden");
  const [intent, setIntent] = useState(() => ({
    nonce: crypto.randomUUID().replaceAll("-", ""),
    as_of: new Date().toISOString(),
  }));
  const [demo, setDemo] = useState<Demo | null>(null);
  const [conversations, setConversations] = useState<
    Record<string, ConversationView>
  >({});
  const [orders, setOrders] = useState<Record<string, OrderView>>({});
  const [submitted, setSubmitted] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const disabled = busy || !session?.api || !!session.preview;
  async function run(action: () => Promise<void>) {
    if (disabled) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function refresh(value = demo) {
    if (!value || !session?.api) return;
    const next: Record<string, ConversationView> = {};
    const nextOrders: Record<string, OrderView> = {};
    for (const customer of value.conversations) {
      const conversation = await session.api.request<ConversationView>(
        `/conversations/${customer.conversation_id}`,
      );
      next[customer.conversation_id] = conversation;
      if (conversation.sales_order_id)
        nextOrders[conversation.sales_order_id] =
          await session.api.request<OrderView>(
            `/orders/${conversation.sales_order_id}`,
          );
    }
    setConversations(next);
    setOrders(nextOrders);
  }
  async function uploadReceipt(cid: string, index: number) {
    if (!demo || !session?.api) return;
    const conversation = conversations[cid];
    if (!conversation?.sales_order_id)
      throw new Error(
        t("Wait for the confirmed order before uploading a receipt."),
      );
    const order = await session.api.request<OrderView>(
      `/orders/${conversation.sales_order_id}`,
    );
    const receipt = demo.receipts[index === 2 ? 1 : 0];
    if (!receipt) throw new Error(t("Synthetic receipt is unavailable."));
    const bytes = Uint8Array.from(atob(receipt.png_base64), (c) =>
      c.charCodeAt(0),
    );
    const evidence = await session.api.request<{ id: string }>("/evidence", {
      method: "POST",
      binary: new Blob([bytes], { type: "image/png" }),
    });
    const job = await session.api.request<{ run_id: string }>(
      `/orders/${order.id}/receipts`,
      {
        method: "POST",
        body: { evidence_id: evidence.id, expected_version: order.version },
      },
    );
    setSubmitted((old) => ({ ...old, [cid]: job.run_id }));
    setNotice(
      t(
        "Receipt queued for the configured extraction worker. Refresh to observe actual results.",
      ),
    );
    await refresh();
  }
  return (
    <section className="surface detail-section" aria-labelledby="demo-title">
      <h2 id="demo-title">{t("Connected synthetic demo workbench")}</h2>
      <p>
        {t(
          "This adds synthetic products, merchant records and customer chats to your enabled demo workspace. It never resets existing data, marks a payment paid or approves dispatch. The configured worker performs actual extraction; results can fail or need human review.",
        )}
      </p>
      <p className="muted">
        {t(
          "Use only an isolated synthetic workspace. Each setup reserves its own identifiers. All customer contacts are fictional; do not contact them or ship goods.",
        )}
      </p>
      {!demo && (
        <form
          className="form-stack"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              const value = await session!.api!.request<Demo>(
                "/simulator/prepare",
                {
                  method: "POST",
                  body: { ...intent, scenario, confirmed: true },
                },
              );
              setDemo(value);
              await refresh(value);
            });
          }}
        >
          <label>
            {t("Demo scenario")}
            <select
              value={scenario}
              onChange={(e) => {
                setScenario(e.target.value);
                setIntent({
                  nonce: crypto.randomUUID().replaceAll("-", ""),
                  as_of: new Date().toISOString(),
                });
              }}
            >
              {["golden", "v1", "v2", "v3", "v4", "v5"].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label>
            <input type="checkbox" required />{" "}
            {t(
              "I authorize additive synthetic setup in this enabled demo workspace.",
            )}
          </label>
          <Button disabled={disabled}>{t("Prepare connected demo")}</Button>
        </form>
      )}
      {demo && (
        <>
          <p role="status">
            {t("Synthetic dataset prepared")}: {demo.scenario}.{" "}
            {t("Actual worker results appear below; no success is assumed.")}
          </p>
          <Button
            variant="outline"
            disabled={disabled}
            onClick={() => void run(() => refresh())}
          >
            {t("Refresh connected demo")}
          </Button>
          {demo.conversations.map((customer, index) => {
            const conversation = conversations[customer.conversation_id];
            const order = conversation?.sales_order_id
              ? orders[conversation.sales_order_id]
              : undefined;
            const token =
              conversation?.sales_reply?.match(/\b[a-f0-9]{12}\b/)?.[0];
            return (
              <article
                className="detail-section"
                key={customer.conversation_id}
              >
                <h3>
                  {customer.name} — {t("Synthetic customer")}
                </h3>
                <Link
                  className="text-link"
                  to={`/conversations/${customer.conversation_id}`}
                >
                  {t("Open conversation")}
                </Link>
                <p style={{ whiteSpace: "pre-wrap" }}>
                  {conversation?.sales_reply ??
                    t(
                      "Waiting for a configured sales worker. Check Jobs for failures.",
                    )}
                </p>
                {!order && token && (
                  <Button
                    disabled={disabled}
                    onClick={() =>
                      void run(async () => {
                        await session!.api!.request(
                          `/conversations/${customer.conversation_id}/messages`,
                          {
                            method: "POST",
                            body: {
                              type: "text",
                              text: `confirm ${token}`,
                              client_message_id: `demo-confirm-${token}`,
                            },
                          },
                        );
                        setNotice(
                          t(
                            "Explicit synthetic customer confirmation queued. Refresh after the worker runs.",
                          ),
                        );
                      })
                    }
                  >
                    {t("Confirm this synthetic customer's quoted order")}
                  </Button>
                )}
                {order && (
                  <>
                    <p>
                      {t("Order")}: {order.id}. {t("Status")}: {order.status}.{" "}
                      {t("Payment")}: {order.payment_status}
                    </p>
                    <Link className="text-link" to={`/orders/${order.id}`}>
                      {t("Review evidence, approvals and simulated dispatch")}
                    </Link>
                    <Button
                      disabled={
                        disabled ||
                        !!submitted[customer.conversation_id] ||
                        order.evidence_version > 0
                      }
                      onClick={() =>
                        void run(() =>
                          uploadReceipt(customer.conversation_id, index),
                        )
                      }
                    >
                      {t(
                        index === 2
                          ? "Submit Bilal's synthetic receipt"
                          : "Submit shared synthetic receipt",
                      )}
                    </Button>
                    {submitted[customer.conversation_id] && (
                      <p>
                        {t("Extraction job")}:{" "}
                        {submitted[customer.conversation_id]}
                      </p>
                    )}
                  </>
                )}
              </article>
            );
          })}
          <details>
            <summary>{t("Review synthetic receipt images")}</summary>
            {demo.receipts.map((receipt) => (
              <figure key={receipt.reference}>
                <img
                  style={{ maxWidth: "100%" }}
                  src={`data:image/png;base64,${receipt.png_base64}`}
                  alt={t(receipt.name)}
                />
                <figcaption>{receipt.reference}</figcaption>
              </figure>
            ))}
          </details>
          {demo.scenario === "v4" && (
            <Button
              disabled={disabled}
              onClick={() =>
                void run(async () => {
                  await session!.api!.request("/statements/import", {
                    method: "POST",
                    body: { source: "csv", csv_text: demo.late_statement_csv },
                  });
                  setNotice(
                    t(
                      "Late synthetic merchant record imported. Normal reinvestigation jobs must now run.",
                    ),
                  );
                  await refresh();
                })
              }
            >
              {t("Import late synthetic merchant record")}
            </Button>
          )}
          <p>
            {t(
              "Curveball: open the held order and review new sender evidence against the synthetic merchant record. A shared receipt alone cannot resolve the conflict. Approve dispatch separately only after verification.",
            )}
          </p>
          <Link className="text-link" to="/activity">
            {t("Watch actual agent activity")}
          </Link>{" "}
          <Link className="text-link" to="/jobs">
            {t("Inspect queued or failed jobs")}
          </Link>
        </>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export function DemoWorkbench() {
  const { session } = useSession();
  return (
    <DemoWorkbenchBody
      key={`${session?.seller}:${session?.uid}:${session?.preview}`}
    />
  );
}
