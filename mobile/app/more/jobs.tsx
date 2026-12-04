import { useQueryClient, useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useEffect } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useI18n } from "../../src/i18n/context";
import { useSession } from "../../src/state/sessionContext";
import { useAppActive } from "../../src/state/useAppActive";
import {
  colors,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../../src/theme/tokens";
import { ErrorCard } from "../../src/components/StateViews";
import { StatusPill } from "../../src/components/StatusPill";
import { describeJobErrorCode } from "../../src/utils/displayLabels";

const labelsEn: Record<string, string> = {
  extract_receipt: "Receipt extraction",
  investigate_claim: "Payment investigation",
  sales_message: "Sales conversation",
  transcribe_voice: "Voice transcription",
  reconcile_payment: "Payment reconciliation",
};

const labelsUr: Record<string, string> = {
  extract_receipt: "رسید سے معلومات اخذ کرنا",
  investigate_claim: "ادائیگی کی تفتیش",
  sales_message: "سیلز گفتگو کا جواب",
  transcribe_voice: "وائس نوٹ کی تحریر",
  reconcile_payment: "ادائیگی کی مطابقت",
};

function Task({ id }: { id: string }) {
  const router = useRouter();
  const { locale, isRtl } = useI18n();
  const { apiClient, sellerId, isOffline } = useSession();
  const active = useAppActive();
  const task = useQuery({
    queryKey: ["seller", sellerId, "job", id],
    queryFn: () => apiClient.getJob(id),
    enabled: !isOffline && active,
    refetchInterval: (query) =>
      active &&
      !isOffline &&
      ["queued", "running"].includes(query.state.data?.status ?? "")
        ? 5000
        : false,
  });
  const data = task.data;
  const cache = useQueryClient();
  const status = data?.status;

  useEffect(() => {
    if (
      status &&
      ["succeeded", "failed", "waiting_human", "cancelled"].includes(status)
    ) {
      for (const kind of [
        "order",
        "orders",
        "graph",
        "claims",
        "metrics",
        "conversation",
        "conversations",
        "messages",
      ])
        void cache.invalidateQueries({ queryKey: ["seller", sellerId, kind] });
    }
  }, [status, cache, sellerId]);

  const copy =
    data?.status === "succeeded"
      ? isRtl
        ? "مکمل ہو گیا۔ نتیجہ دیکھنے کے لیے متعلقہ آرڈر یا گفتگو کھولیں۔ (خودکار کام مکمل ہونے سے ادائیگی یا ڈسپیچ خود منظور نہیں ہوتا۔)"
        : "Completed. Open the related order or conversation to see the result. Task completion never approves payment or dispatch on its own."
      : data?.status === "waiting_human"
        ? isRtl
          ? "آگے بڑھنے کے لیے آپ کا انسانی جائزہ درکار ہے۔"
          : "Needs your review before work can continue."
        : data?.status === "failed"
          ? isRtl
            ? "ناکام ہوا۔ دوبارہ کوشش سے پہلے وجہ چیک کریں۔"
            : "Failed. Review the reason before trying again."
          : data?.status === "cancelled"
            ? isRtl
              ? "منسوخ کر دیا گیا۔ متعلقہ آرڈر منسوخ نہیں ہوا۔"
              : "Cancelled. The related order has not been cancelled."
            : isRtl
              ? "بیک گراؤنڈ میں کام جاری ہے۔"
              : "Work is processing in the background.";

  const titleMap = isRtl ? labelsUr : labelsEn;
  const title = data
    ? (titleMap[data.kind] ?? data.kind.replace(/_/g, " "))
    : isRtl
      ? "ٹاسک لوڈ ہو رہا ہے…"
      : "Loading task…";

  const statusTone =
    data?.status === "succeeded"
      ? ("emerald" as const)
      : data?.status === "failed"
        ? ("red" as const)
        : data?.status === "waiting_human"
          ? ("amber" as const)
          : ("neutral" as const);

  const openRelated = () => {
    if (!data) return;
    if (data.kind === "sales_message" || data.kind === "transcribe_voice") {
      router.push("/(tabs)/inbox");
      return;
    }
    router.push("/(tabs)/orders");
  };

  return (
    <View style={styles.card}>
      <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
        <Text style={[styles.cardTitle, isRtl && styles.textRtl]}>{title}</Text>
        {data ? (
          <StatusPill
            label={data.status.replace(/_/g, " ")}
            tone={statusTone}
          />
        ) : null}
      </View>

      {data && (
        <>
          <Text style={[styles.meta, isRtl && styles.textRtl]}>
            {isRtl
              ? `کوششیں: ${data.attempts} · حوالہ: ${data.run_id.slice(0, 10)}`
              : `${data.attempts} attempt(s) · ref ${data.run_id.slice(0, 10)}`}
          </Text>
          <Text style={[styles.body, isRtl && styles.textRtl]}>{copy}</Text>
          {!!data.error_code && (
            <View style={styles.reasonBox}>
              <Text style={[styles.reasonText, isRtl && styles.textRtl]}>
                {describeJobErrorCode(data.error_code, locale)}
              </Text>
            </View>
          )}
        </>
      )}

      {task.error && (
        <ErrorCard
          message={
            isRtl ? "یہ ٹاسک لوڈ نہیں ہو سکا۔" : "Could not load this task."
          }
          onRetry={() => void task.refetch()}
        />
      )}

      <View style={[styles.actionsRow, isRtl && styles.rowRtl]}>
        <Pressable
          accessibilityRole="button"
          onPress={() => void task.refetch()}
          disabled={isOffline}
          style={styles.actionBtn}
        >
          <Text style={styles.actionText}>
            {isRtl ? "حالت تازہ کریں" : "Refresh status"}
          </Text>
        </Pressable>

        {data ? (
          <Pressable
            accessibilityRole="button"
            onPress={openRelated}
            style={styles.actionBtn}
          >
            <Text style={styles.actionText}>
              {data.kind === "sales_message" || data.kind === "transcribe_voice"
                ? isRtl
                  ? "ان باکس کھولیں"
                  : "Open Inbox"
                : isRtl
                  ? "آرڈرز کھولیں"
                  : "Open Orders"}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export default function JobsScreen() {
  const router = useRouter();
  const { isRtl } = useI18n();
  const { trackedJobs = [], mode } = useSession();

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.back()}
          style={[styles.backBtn, isRtl && { alignSelf: "flex-end" }]}
        >
          <Text style={styles.backText}>{isRtl ? "واپس ←" : "← Back"}</Text>
        </Pressable>

        <Text style={[styles.heroTitle, isRtl && styles.textRtl]}>
          {isRtl ? "بیک گراؤنڈ ٹاسکس" : "Background tasks"}
        </Text>

        <Text style={[styles.body, isRtl && styles.textRtl]}>
          {isRtl
            ? "اس سیشن میں جمع کرائے گئے کام۔ ادائیگی کی تصدیق اور ڈسپیچ منظوری الگ رہتی ہے۔"
            : "Tasks submitted in this session. Payment verification and dispatch approval remain separate."}
        </Text>

        {mode === "preview" ? (
          <Text style={[styles.body, isRtl && styles.textRtl]}>
            {isRtl
              ? "پری ویو موڈ مقامی فرضی کارروائیاں استعمال کرتا ہے۔"
              : "Preview uses synthetic local actions."}
          </Text>
        ) : (
          trackedJobs.map((id) => <Task key={id} id={id} />)
        )}

        {mode !== "preview" && !trackedJobs.length && (
          <Text style={[styles.body, isRtl && styles.textRtl]}>
            {isRtl
              ? "اس سیشن میں ابھی کوئی بیک گراؤنڈ ٹاسک نہیں۔"
              : "No tasks tracked in this session."}
          </Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    padding: spacing.screen,
    gap: 16,
  },
  backBtn: {
    minHeight: touchTarget.minHeight,
    minWidth: touchTarget.minWidth,
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  backText: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
    fontWeight: "600",
  },
  heroTitle: {
    ...typography.heroTitle,
    color: colors.textPrimary,
  },
  card: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: spacing.md + 2,
    borderRadius: radius.lg,
    gap: 10,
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
  cardTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
    fontWeight: "700",
    flex: 1,
  },
  meta: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  body: {
    ...typography.body,
    color: colors.textSecondary,
  },
  reasonBox: {
    backgroundColor: colors.amberBg,
    borderColor: colors.amberBorder,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  reasonText: {
    ...typography.caption,
    color: colors.amber,
    fontWeight: "600",
  },
  actionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
  },
  actionBtn: {
    minHeight: touchTarget.minHeight,
    justifyContent: "center",
  },
  actionText: {
    ...typography.bodyMedium,
    color: colors.accentBlue,
    fontWeight: "600",
  },
});
