import React, { useState } from "react";
import { Image, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useSession } from "../state/sessionContext";
import { useI18n } from "../i18n/context";
import type { ConnectedDemoView } from "../api/client";
import type { ConversationView, OrderView } from "../api/types";
import { colors, spacing } from "../theme/tokens";

function DemoWorkbenchBody() {
  const { apiClient, mode, isOffline } = useSession();
  const { copy } = useI18n();
  const router = useRouter();
  const [scenario, setScenario] = useState("golden");
  const [confirmed, setConfirmed] = useState(false);
  const [intent] = useState(() => ({
    nonce: Array.from({ length: 32 }, () =>
      Math.floor(Math.random() * 16).toString(16),
    ).join(""),
    as_of: new Date().toISOString(),
  }));
  const [demo, setDemo] = useState<ConnectedDemoView | null>(null);
  const [conversations, setConversations] = useState<
    Record<string, ConversationView>
  >({});
  const [orders, setOrders] = useState<Record<string, OrderView>>({});
  const [submitted, setSubmitted] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const disabled = busy || isOffline || mode === "preview";
  async function run(task: () => Promise<void>) {
    if (disabled) return;
    setBusy(true);
    setMessage("");
    try {
      await task();
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : copy("Action unavailable. Try again."),
      );
    } finally {
      setBusy(false);
    }
  }
  async function refresh(value = demo) {
    if (!value) return;
    const next: Record<string, ConversationView> = {};
    const nextOrders: Record<string, OrderView> = {};
    for (const row of value.conversations) {
      const c = await apiClient.getConversation(row.conversation_id);
      next[c.id] = c;
      if (c.sales_order_id)
        nextOrders[c.sales_order_id] = await apiClient.getOrder(
          c.sales_order_id,
        );
    }
    setConversations(next);
    setOrders(nextOrders);
  }
  function button(label: string, task: () => Promise<void>, extra = false) {
    return (
      <Pressable
        accessibilityRole="button"
        disabled={disabled || extra}
        style={[styles.button, (disabled || extra) && styles.disabled]}
        onPress={() => void run(task)}
      >
        <Text style={styles.text}>{copy(label)}</Text>
      </Pressable>
    );
  }
  async function receipt(cid: string, index: number) {
    if (!demo) return;
    const c = conversations[cid];
    if (!c?.sales_order_id) return;
    const order = await apiClient.getOrder(c.sales_order_id);
    const value = demo.receipts[index === 2 ? 1 : 0];
    if (!value) throw new Error(copy("Synthetic receipt is unavailable."));
    const bytes = Uint8Array.from(atob(value.png_base64), (char) =>
      char.charCodeAt(0),
    );
    const evidence = await apiClient.uploadEvidence(
      bytes.buffer,
      "image/png",
      `demo-evidence:${intent.nonce}:${index === 2 ? 1 : 0}`,
    );
    const job = await apiClient.submitReceipt(
      order.id,
      order.version,
      evidence.id,
    );
    setSubmitted((old) => ({ ...old, [cid]: job.run_id }));
    setMessage(
      copy(
        "Receipt queued for the configured extraction worker. Refresh to observe actual results.",
      ),
    );
    await refresh();
  }
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.text}>
        {copy("Connected synthetic demo workbench")}
      </Text>
      <Text style={styles.text}>
        {copy(
          "This adds synthetic products, merchant records and customer chats to your enabled demo workspace. It never resets existing data, marks a payment paid or approves dispatch. The configured worker performs actual extraction; results can fail or need human review.",
        )}
      </Text>
      {!demo && (
        <View>
          {["golden", "v1", "v2", "v3", "v4", "v5"].map((value) => (
            <Pressable
              key={value}
              style={styles.button}
              accessibilityRole="radio"
              accessibilityState={{ checked: value === scenario }}
              onPress={() => setScenario(value)}
            >
              <Text style={styles.text}>
                {value === scenario ? "[x] " : "[ ] "}
                {value}
              </Text>
            </Pressable>
          ))}
          <Text style={styles.text}>
            {copy(
              "I authorize additive synthetic setup in this enabled demo workspace.",
            )}
          </Text>
          <Switch
            accessibilityLabel={copy("Confirm synthetic demo setup")}
            value={confirmed}
            onValueChange={setConfirmed}
          />
          {button(
            "Prepare connected demo",
            async () => {
              const result = await apiClient.prepareConnectedDemo({
                ...intent,
                scenario,
                confirmed: true,
              });
              setDemo(result);
              await refresh(result);
            },
            !confirmed,
          )}
        </View>
      )}
      {demo && (
        <View>
          {button("Refresh connected demo", () => refresh())}
          {demo.conversations.map((row, index) => {
            const c = conversations[row.conversation_id];
            const order = c?.sales_order_id
              ? orders[c.sales_order_id]
              : undefined;
            const token = c?.sales_reply?.match(/\b[a-f0-9]{12}\b/)?.[0];
            return (
              <View key={row.conversation_id} style={styles.card}>
                <Text style={styles.text}>
                  {row.name}: {copy("Synthetic customer")}
                </Text>
                <Pressable
                  accessibilityRole="link"
                  style={styles.button}
                  onPress={() =>
                    router.push({
                      pathname: "/chat/[id]",
                      params: { id: row.conversation_id },
                    })
                  }
                >
                  <Text style={styles.text}>{copy("Open conversation")}</Text>
                </Pressable>
                <Text style={styles.text}>
                  {c?.sales_reply ??
                    copy(
                      "Waiting for a configured sales worker. Check Jobs for failures.",
                    )}
                </Text>
                {!order &&
                  token &&
                  button(
                    "Confirm this synthetic customer's quoted order",
                    async () => {
                      await apiClient.sendMessage(row.conversation_id, {
                        type: "text",
                        text: `confirm ${token}`,
                        client_message_id: `demo-confirm-${token}`,
                      });
                      setMessage(
                        copy(
                          "Explicit synthetic customer confirmation queued. Refresh after the worker runs.",
                        ),
                      );
                    },
                  )}
                {order && (
                  <View>
                    <Text style={styles.text}>
                      {order.status} / {order.payment_status}
                    </Text>
                    <Pressable
                      accessibilityRole="link"
                      style={styles.button}
                      onPress={() =>
                        router.push({
                          pathname: "/order/[id]",
                          params: { id: order.id },
                        })
                      }
                    >
                      <Text style={styles.text}>
                        {copy(
                          "Review evidence, approvals and simulated dispatch",
                        )}
                      </Text>
                    </Pressable>
                    {button(
                      index === 2
                        ? "Submit Bilal's synthetic receipt"
                        : "Submit shared synthetic receipt",
                      () => receipt(row.conversation_id, index),
                      !!submitted[row.conversation_id] ||
                        order.evidence_version > 0,
                    )}
                  </View>
                )}
              </View>
            );
          })}
          {demo.receipts.map((value) => (
            <Image
              key={value.reference}
              accessibilityLabel={copy(value.name)}
              source={{ uri: `data:image/png;base64,${value.png_base64}` }}
              style={{ width: "100%", height: 240 }}
              resizeMode="contain"
            />
          ))}
          {demo.scenario === "v4" &&
            button("Import late synthetic merchant record", async () => {
              await apiClient.importCsvStatement({
                source: "csv",
                csv_text: demo.late_statement_csv,
              });
              await refresh();
            })}
          <Text style={styles.text}>
            {copy(
              "Curveball: open the held order and review new sender evidence against the synthetic merchant record. A shared receipt alone cannot resolve the conflict. Approve dispatch separately only after verification.",
            )}
          </Text>
        </View>
      )}
      {!!message && (
        <Text accessibilityRole="alert" style={styles.text}>
          {message}
        </Text>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  card: {
    padding: spacing.md,
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: 16,
  },
  text: { fontSize: 16, lineHeight: 24, color: colors.textPrimary },
  button: {
    minHeight: 48,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    justifyContent: "center",
  },
  disabled: { opacity: 0.5 },
});

export function DemoWorkbench() {
  const { sellerId, actorUid, mode } = useSession();
  return <DemoWorkbenchBody key={`${sellerId}:${actorUid}:${mode}`} />;
}
