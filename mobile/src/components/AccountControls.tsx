import React, { useState } from "react";
import {
  Pressable,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSession } from "../state/sessionContext";
import { useI18n } from "../i18n/context";
import { confirmOwnerIdentity } from "../auth/firebaseAuth";
import { colors, spacing } from "../theme/tokens";

type Member = { id: string; role: "owner" | "staff" | null; version: number };
type ExportPage = {
  collection: string;
  items: unknown[];
  next_cursor: string | null;
};
type Erasure = { id: string; phase: string; version: number };
const collections = [
  "orders",
  "customers",
  "conversations",
  "messages",
  "products",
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
  const { mode, apiClient, isOffline } = useSession();
  const { copy, isRtl } = useI18n();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [password, setPassword] = useState("");
  const [uid, setUid] = useState("");
  const [grantConfirmed, setGrantConfirmed] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [collection, setCollection] = useState("orders");
  const [conversation, setConversation] = useState("");
  const [page, setPage] = useState<ExportPage | null>(null);
  const [reason, setReason] = useState("");
  const [eraseConfirmed, setEraseConfirmed] = useState(false);
  const [erasure, setErasure] = useState<Erasure | null>(null);
  const disabled = busy || isOffline || mode === "preview";
  async function run(action: () => Promise<void>) {
    if (disabled) return;
    setBusy(true);
    setFeedback("");
    try {
      await action();
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : copy("Action unavailable. Try again."),
      );
    } finally {
      setBusy(false);
    }
  }
  async function loadMembers(next?: string) {
    const result = await apiClient.listMembers(next);
    setMembers(result);
    setCursor(result.length === 50 ? (result[49]?.id ?? undefined) : undefined);
  }
  const textStyle = [styles.text, isRtl && styles.rtl];
  function action(
    label: string,
    task: () => Promise<void>,
    extraDisabled = false,
  ) {
    return (
      <Pressable
        accessibilityRole="button"
        disabled={disabled || extraDisabled}
        accessibilityState={{ disabled: disabled || extraDisabled }}
        onPress={() => void run(task)}
        style={[styles.button, (disabled || extraDisabled) && styles.disabled]}
      >
        <Text style={textStyle}>{copy(label)}</Text>
      </Pressable>
    );
  }
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={textStyle}>
        {copy("Privacy and account data")}
      </Text>
      <Text style={textStyle}>
        {copy(
          "SellerOS processes customer contacts, chats and payment evidence for order handling. AI receives minimized content. Evidence is private; payment decisions use merchant records. Simulated channels do not contact customers.",
        )}
      </Text>
      <Text style={textStyle}>
        {copy(
          "Use synthetic data for this prototype. Real-user consent, provider settings, retention and backup policies require owner review. Exported files may contain personal data; keep them private. Contact your workspace owner for privacy requests.",
        )}
      </Text>
      <Text style={textStyle}>
        {copy(
          "These controls require a recently signed-in owner. Erasure remains disabled unless the server has explicitly enabled the reviewed workflow.",
        )}
      </Text>
      <Text style={textStyle}>{copy("Confirm your password")}</Text>
      <TextInput
        style={styles.input}
        accessibilityLabel={copy("Confirm your password")}
        secureTextEntry
        autoComplete="current-password"
        value={password}
        onChangeText={setPassword}
        maxLength={256}
      />
      {action(
        "Confirm identity",
        async () => {
          const value = password;
          setPassword("");
          await confirmOwnerIdentity(value);
          setFeedback(
            copy("Identity confirmed. You can now use owner controls."),
          );
        },
        !password,
      )}
      <Text accessibilityRole="header" style={textStyle}>
        {copy("Export a private data page")}
      </Text>
      <View>
        {collections.map((name) => (
          <Pressable
            key={name}
            accessibilityRole="radio"
            accessibilityState={{ checked: collection === name }}
            accessibilityLabel={name}
            style={styles.button}
            onPress={() => {
              setCollection(name);
              setPage(null);
            }}
          >
            <Text style={textStyle}>
              {collection === name ? "● " : "○ "}
              {name}
            </Text>
          </Pressable>
        ))}
      </View>
      {collection === "messages" && (
        <TextInput
          accessibilityLabel={copy("Conversation ID")}
          style={styles.input}
          value={conversation}
          onChangeText={(value) => {
            setConversation(value);
            setPage(null);
          }}
          maxLength={128}
        />
      )}
      {action(
        "Load export page",
        async () =>
          setPage(
            await apiClient.exportPrivatePage(
              collection,
              undefined,
              conversation || undefined,
            ),
          ),
        collection === "messages" && !conversation,
      )}
      {page && (
        <View>
          <Text style={textStyle}>
            {copy("Records in this page")}: {page.items.length}.{" "}
            {copy(
              page.next_cursor
                ? "More pages remain. Export each page separately."
                : "This is the last page for this collection.",
            )}
          </Text>
          {action("Share private JSON page", async () => {
            await Share.share({
              title: "SellerOS private export",
              message: JSON.stringify(page, null, 2),
            });
          })}
          {action(
            "Next export page",
            async () =>
              setPage(
                await apiClient.exportPrivatePage(
                  collection,
                  page.next_cursor || undefined,
                  conversation || undefined,
                ),
              ),
            !page.next_cursor,
          )}
          {action("Clear private export", async () => setPage(null))}
        </View>
      )}
      <Text accessibilityRole="header" style={textStyle}>
        {copy("Request workspace erasure")}
      </Text>
      <TextInput
        accessibilityLabel={copy("Reason for erasure")}
        value={reason}
        onChangeText={setReason}
        maxLength={1000}
        multiline
        style={styles.input}
      />
      <Text style={textStyle}>
        {copy(
          "I understand this requests deletion of this workspace and may revoke access. Backups follow the reviewed retention policy.",
        )}
      </Text>
      <Switch
        accessibilityLabel={copy("Confirm workspace erasure")}
        value={eraseConfirmed}
        onValueChange={setEraseConfirmed}
      />
      {action(
        "Request erasure",
        async () => {
          setErasure(await apiClient.requestErasure(reason.trim()));
          setPage(null);
          setReason("");
          setEraseConfirmed(false);
        },
        !eraseConfirmed || !reason.trim() || !!erasure,
      )}
      {erasure && (
        <View>
          <Text style={textStyle}>
            {copy("Phase")}: {erasure.phase}
          </Text>
          {action("Refresh erasure status", async () =>
            setErasure(await apiClient.erasureStatus(erasure.id)),
          )}
          {action(
            "Continue requested erasure",
            async () =>
              setErasure(
                await apiClient.advanceErasure(erasure.id, erasure.version),
              ),
            erasure.phase === "complete",
          )}
        </View>
      )}
      <Text accessibilityRole="header" style={textStyle}>
        {copy("Staff access")}
      </Text>
      <Text style={textStyle}>
        {copy(
          "Add an existing Firebase user by UID. This grants staff access to this workspace only; it does not create an account or send an invitation. Owner transfer requires separate review.",
        )}
      </Text>
      {action("Load workspace members", () => loadMembers())}
      {members.map((member) => (
        <View key={member.id}>
          <Text style={textStyle}>
            {member.id}:{" "}
            {copy(
              member.role === null
                ? "Revoked"
                : member.role === "owner"
                  ? "Owner"
                  : "Staff",
            )}
          </Text>
          {member.role !== "owner" &&
            action(
              member.role ? "Revoke staff access" : "Restore staff access",
              async () => {
                await apiClient.changeMember(
                  member.id,
                  member.version,
                  member.role ? null : "staff",
                );
                await loadMembers();
              },
            )}
        </View>
      ))}
      {action("Next members page", () => loadMembers(cursor), !cursor)}
      <TextInput
        accessibilityLabel={copy("Existing user UID")}
        value={uid}
        onChangeText={setUid}
        autoCapitalize="none"
        maxLength={128}
        style={styles.input}
      />
      <Text style={textStyle}>
        {copy(
          "I confirm this user should have staff access to this workspace.",
        )}
      </Text>
      <Switch
        accessibilityLabel={copy("Confirm staff access grant")}
        value={grantConfirmed}
        onValueChange={setGrantConfirmed}
      />
      {action(
        "Grant staff access",
        async () => {
          await apiClient.changeMember(uid.trim(), 0, "staff");
          setUid("");
          setGrantConfirmed(false);
          await loadMembers();
          setFeedback(copy("Staff access granted."));
        },
        !grantConfirmed || !uid.trim(),
      )}
      {!!feedback && (
        <Text accessibilityRole="alert" style={textStyle}>
          {feedback}
        </Text>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    padding: spacing.md,
    gap: spacing.sm,
    borderRadius: 16,
  },
  text: { color: colors.textPrimary, fontSize: 16, lineHeight: 24 },
  rtl: { textAlign: "right" },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 12,
    color: colors.textPrimary,
  },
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

export function AccountControls() {
  const { sellerId, actorUid, mode } = useSession();
  return <AccountControlsBody key={`${sellerId}:${actorUid}:${mode}`} />;
}
