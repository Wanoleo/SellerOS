import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { ConversationView } from "../api/types";
import { ApiError } from "../api/client";
import { useSession } from "../state/sessionContext";
import { useI18n } from "../i18n/context";
import { handoffReasonLabel } from "../utils/displayLabels";
import {
  colors,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../theme/tokens";

export function ConversationControl({
  conversation,
  refresh,
}: {
  conversation: ConversationView;
  refresh: () => void;
}) {
  const { apiClient, mode, isOffline } = useSession();
  const { locale, isRtl } = useI18n();
  const [reason, setReason] = useState("");
  const [open, setOpen] = useState(Boolean(conversation.human_takeover));
  const [text, setText] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [pending, setPending] = useState<{
    action: "reply" | "takeover";
    body: {
      expected_version: number;
      enabled?: boolean;
      reason?: string;
      text?: string;
      confirmed?: boolean;
    };
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handoffText = handoffReasonLabel(conversation.handoff_reason, locale);

  async function submit(reply: boolean) {
    if (busy || isOffline || mode !== "api") return;
    const payload = pending ?? {
      action: reply ? ("reply" as const) : ("takeover" as const),
      body: reply
        ? { expected_version: conversation.version, text, confirmed }
        : {
            expected_version: conversation.version,
            enabled: !conversation.human_takeover,
            reason,
          },
    };
    setPending(payload);
    setBusy(true);
    setError("");
    setStatusMsg("");
    try {
      await apiClient.controlConversation(
        conversation.id,
        payload.action,
        payload.body,
      );
      setPending(null);
      setText("");
      setReason("");
      setConfirmed(false);
      setStatusMsg(
        payload.action === "reply"
          ? isRtl
            ? "سیلر کا جواب محفوظ کر لیا گیا (نقلی چینل)۔"
            : "Seller reply recorded in this simulated conversation."
          : payload.body.enabled
            ? isRtl
              ? "آپ نے گفتگو سنبھال لی؛ خودکار جواب بند ہے۔"
              : "Seller takeover enabled; automated replies paused."
            : isRtl
              ? "خودکار سیلز معاون دوبارہ فعال کر دیا گیا۔"
              : "Automated conversation assistant resumed.",
      );
      refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Request unavailable.");
      if (
        cause instanceof ApiError &&
        cause.status > 0 &&
        cause.status < 500 &&
        ![408, 429].includes(cause.status)
      ) {
        setPending(null);
        refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  const locked = busy || !!pending || isOffline;

  if (!open) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: false }}
        onPress={() => setOpen(true)}
        style={[
          styles.collapsedCard,
          conversation.human_takeover && styles.collapsedTakeover,
        ]}
      >
        <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
          <Text style={[styles.collapsedTitle, isRtl && styles.textRtl]}>
            {conversation.human_takeover
              ? isRtl
                ? "سیلر کنٹرول فعال ہے — جواب دیں یا خودکار موڈ بحال کریں"
                : "Seller takeover active — manage replies"
              : isRtl
                ? "گفتگو کا کنٹرول منظم کریں"
                : "Manage conversation control"}
          </Text>
        </View>
        {handoffText ? (
          <Text style={[styles.handoffBannerText, isRtl && styles.textRtl]}>
            {isRtl ? `وجہ: ${handoffText}` : `Handoff reason: ${handoffText}`}
          </Text>
        ) : null}
      </Pressable>
    );
  }

  return (
    <View
      style={[
        styles.card,
        conversation.human_takeover && styles.collapsedTakeover,
      ]}
    >
      <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
        <Text style={[styles.title, isRtl && styles.textRtl]}>
          {conversation.human_takeover
            ? isRtl
              ? "خودکار گفتگو بند ہے؛ فروخت کنندہ جواب دے رہا ہے۔"
              : "Seller takeover: automated order creation is paused."
            : isRtl
              ? "خودکار گفتگو فعال ہے۔"
              : "Automated conversation is active."}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: true }}
          onPress={() => setOpen(false)}
          style={styles.closeBtn}
        >
          <Text style={styles.closeBtnText}>
            {isRtl ? "بند کریں" : "Close conversation controls"}
          </Text>
        </Pressable>
      </View>

      {handoffText ? (
        <View style={styles.handoffBadge}>
          <Text style={[styles.handoffBannerText, isRtl && styles.textRtl]}>
            {isRtl ? `وجہ: ${handoffText}` : `Handoff reason: ${handoffText}`}
          </Text>
        </View>
      ) : null}

      <TextInput
        accessibilityLabel={
          isRtl ? "اختیار بدلنے کی وجہ" : "Reason for changing control"
        }
        placeholder={
          isRtl ? "کنٹرول بدلنے کی وجہ لکھیں…" : "Reason for changing control"
        }
        placeholderTextColor={colors.textMuted}
        style={[styles.input, isRtl && styles.textRtl]}
        value={reason}
        onChangeText={setReason}
        editable={!locked}
        maxLength={4000}
      />

      <Pressable
        accessibilityRole="button"
        style={[
          styles.primaryBtn,
          (locked || !reason.trim() || mode !== "api") && styles.disabled,
        ]}
        disabled={locked || !reason.trim() || mode !== "api"}
        onPress={() => void submit(false)}
      >
        <Text style={styles.primaryBtnText}>
          {conversation.human_takeover
            ? isRtl
              ? "خودکار گفتگو بحال کریں"
              : "Resume automation"
            : isRtl
              ? "خود جواب دیں"
              : "Take over conversation"}
        </Text>
      </Pressable>

      {mode !== "api" ? (
        <Text style={[styles.helper, isRtl && styles.textRtl]}>
          {isRtl
            ? "لائیو ٹیک اوور اور سیلر جواب کے لیے API موڈ میں سائن ان کریں۔"
            : "Sign in to API mode to toggle takeover or record seller replies."}
        </Text>
      ) : !reason.trim() ? (
        <Text style={[styles.helper, isRtl && styles.textRtl]}>
          {isRtl
            ? "کنٹرول تبدیل کرنے سے پہلے مختصر وجہ درج کریں۔"
            : "Enter a brief reason above to enable takeover or resume."}
        </Text>
      ) : null}

      {conversation.human_takeover && (
        <View style={styles.replySection}>
          <TextInput
            accessibilityLabel={isRtl ? "سیلر کا جواب" : "Seller reply"}
            placeholder={isRtl ? "گاہک کے لیے جواب لکھیں…" : "Seller reply"}
            placeholderTextColor={colors.textMuted}
            multiline
            style={[styles.input, isRtl && styles.textRtl]}
            value={text}
            onChangeText={setText}
            editable={!locked}
            maxLength={4000}
          />
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: confirmed }}
            style={styles.checkRow}
            disabled={locked}
            onPress={() => setConfirmed((value) => !value)}
          >
            <Text style={[styles.checkText, isRtl && styles.textRtl]}>
              {confirmed ? "✓ " : "□ "}
              {isRtl
                ? "تصدیق: فرضی جواب صرف ایپ میں رہے گا، واٹس ایپ پر نہیں جائے گا۔"
                : "Confirm: simulated reply stays in the app."}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={[
              styles.primaryBtn,
              (locked || !confirmed || !text.trim()) && styles.disabled,
            ]}
            disabled={locked || !confirmed || !text.trim()}
            onPress={() => void submit(true)}
          >
            <Text style={styles.primaryBtnText}>
              {isRtl ? "جواب درج کریں" : "Record seller reply"}
            </Text>
          </Pressable>
        </View>
      )}

      {pending && !busy && (
        <Pressable
          accessibilityRole="button"
          style={styles.secondaryBtn}
          onPress={() => void submit(pending.action === "reply")}
        >
          <Text style={styles.secondaryBtnText}>
            {isRtl ? "وہی درخواست دوبارہ بھیجیں" : "Retry exact request"}
          </Text>
        </Pressable>
      )}

      {!!statusMsg && (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.statusText, isRtl && styles.textRtl]}
        >
          {statusMsg}
        </Text>
      )}

      {!!error && (
        <Text
          accessibilityRole="alert"
          style={[styles.errorText, isRtl && styles.textRtl]}
        >
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  collapsedCard: {
    minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    backgroundColor: colors.tray,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    justifyContent: "center",
    gap: 4,
  },
  collapsedTakeover: {
    backgroundColor: colors.amberBg,
    borderColor: colors.amberBorder,
  },
  collapsedTitle: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  card: {
    padding: spacing.md,
    gap: spacing.xs + 2,
    backgroundColor: colors.tray,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.xs,
    flexWrap: "wrap",
  },
  rowRtl: {
    flexDirection: "row-reverse",
  },
  textRtl: {
    textAlign: "right",
  },
  title: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.textPrimary,
    flex: 1,
  },
  closeBtn: {
    minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.sm,
    justifyContent: "center",
  },
  closeBtnText: {
    ...typography.caption,
    fontWeight: "600",
    color: colors.accentBlue,
  },
  handoffBadge: {
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: colors.amberBorder,
  },
  handoffBannerText: {
    ...typography.caption,
    color: colors.amber,
    fontWeight: "600",
  },
  input: {
    minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 10,
    color: colors.textPrimary,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    ...typography.body,
  },
  primaryBtn: {
    minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    backgroundColor: colors.ink,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.textOnPrimary,
  },
  secondaryBtn: {
    minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  replySection: {
    gap: spacing.xs + 2,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: colors.borderStrong,
  },
  checkRow: {
    minHeight: touchTarget.minHeight,
    justifyContent: "center",
    paddingVertical: 6,
  },
  checkText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: "500",
  },
  helper: {
    ...typography.micro,
    color: colors.textSecondary,
  },
  statusText: {
    ...typography.caption,
    color: colors.emerald,
    fontWeight: "600",
  },
  errorText: {
    ...typography.caption,
    color: colors.red,
  },
  disabled: {
    opacity: 0.45,
  },
});
