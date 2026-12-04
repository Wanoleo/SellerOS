import { TranslatedText } from "../../src/components/TranslatedText";
import { useAppActive } from "../../src/state/useAppActive";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiError } from "../../src/api/client";
import { AppIcon } from "../../src/components/AppIcon";
import {
  EmptyCard,
  ErrorCard,
  ModeAndStatusBanners,
  SkeletonBlock,
} from "../../src/components/StateViews";
import { StatusPill } from "../../src/components/StatusPill";
import { useI18n } from "../../src/i18n/context";
import { usePreviewStore } from "../../src/preview/PreviewDataStore";
import { useSession } from "../../src/state/sessionContext";
import { glassCardSubtle } from "../../src/theme/glass";
import {
  colors,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../../src/theme/tokens";
import { formatCodeLtr } from "../../src/utils/money";
import { LiveActivity } from "../../src/components/LiveActivity";

export default function ActivityScreen() {
  const appActive = useAppActive();
  const router = useRouter();
  const { t, isRtl, copy } = useI18n();
  const { mode, sellerId, isOffline, apiClient } = useSession();
  const preview = usePreviewStore();
  const [cursor, setCursor] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [actionDraft, setActionDraft] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [actorDraft, setActorDraft] = useState("");
  const [targetDraft, setTargetDraft] = useState("");
  const [scopeFilter, setScopeFilter] = useState({ actor: "", target: "" });
  const [expanded, setExpanded] = useState("");

  const isPreview = mode === "preview";

  const auditQuery = useQuery({
    queryKey: ["seller", sellerId, "audit", cursor, actionFilter, scopeFilter],
    queryFn: () =>
      apiClient.listAudit({
        limit: 30,
        cursor,
        action: actionFilter || undefined,
        actor_id: scopeFilter.actor || undefined,
        target_id: scopeFilter.target || undefined,
      }),
    enabled: !isPreview && !isOffline,
    refetchInterval: appActive && !isPreview && !isOffline ? 20_000 : false,
  });

  const items = isPreview
    ? preview.audit.filter(
        (event) =>
          (!actionFilter || event.action === actionFilter) &&
          (!scopeFilter.actor || event.actor_id === scopeFilter.actor) &&
          (!scopeFilter.target || event.target_id === scopeFilter.target),
      )
    : (auditQuery.data?.items ?? []);
  const error = !isPreview ? (auditQuery.error as ApiError | null) : null;

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={[styles.navBar, isRtl && styles.rowRtl]}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel={copy("Back")}
          style={styles.backBtn}
        >
          <AppIcon
            name={isRtl ? "arrow-right" : "arrow-left"}
            size={20}
            color={colors.textPrimary}
          />
        </Pressable>
        <Text style={styles.navTitle}>{t.moreActivity}</Text>
        <View style={styles.backBtn} />
      </View>

      {error ? (
        <View style={styles.pad}>
          <ErrorCard
            message={error.message}
            requestId={error.requestId}
            onRetry={() => void auditQuery.refetch()}
          />
        </View>
      ) : null}

      {!isPreview && auditQuery.isLoading ? (
        <View style={styles.pad}>
          <SkeletonBlock height={72} />
          <SkeletonBlock height={72} />
        </View>
      ) : (
        <FlatList
          showsVerticalScrollIndicator={false}
          data={items.filter((item) =>
            `${item.action} ${item.actor_id} ${item.target_id} ${item.created_at}`
              .toLowerCase()
              .includes(filter.toLowerCase()),
          )}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <View style={{ gap: 12 }}>
              <ModeAndStatusBanners isOffline={isOffline} />
              <LiveActivity key={sellerId} />
              <TextInput
                accessibilityLabel={
                  isRtl
                    ? "تمام تاریخ میں کارروائی تلاش کریں"
                    : "Search all history by exact action"
                }
                placeholder={copy("dispatch.approved")}
                value={actionDraft}
                onChangeText={setActionDraft}
                maxLength={128}
                style={{
                  minHeight: touchTarget.minHeight,
                  padding: 10,
                  color: colors.textPrimary,
                }}
              />
              <TextInput
                accessibilityLabel={
                  isRtl ? "صارف کی شناخت (اختیاری)" : "Actor ID (optional)"
                }
                placeholder={
                  isRtl ? "صارف کی شناخت (اختیاری)" : "Actor ID (optional)"
                }
                value={actorDraft}
                onChangeText={setActorDraft}
                maxLength={128}
                style={styles.filterInput}
              />
              <TextInput
                accessibilityLabel={
                  isRtl ? "ریکارڈ کی شناخت (اختیاری)" : "Target ID (optional)"
                }
                placeholder={
                  isRtl ? "ریکارڈ کی شناخت (اختیاری)" : "Target ID (optional)"
                }
                value={targetDraft}
                onChangeText={setTargetDraft}
                maxLength={128}
                style={styles.filterInput}
              />
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setCursor(null);
                  setActionFilter(actionDraft.trim());
                  setScopeFilter({
                    actor: actorDraft.trim(),
                    target: targetDraft.trim(),
                  });
                }}
                style={{
                  minHeight: touchTarget.minHeight,
                  justifyContent: "center",
                }}
              >
                <Text style={styles.meta}>
                  {isRtl
                    ? "تاریخ پر فلٹر لگائیں"
                    : "Apply business-wide action filter"}
                </Text>
              </Pressable>
              <TextInput
                accessibilityLabel={copy("Filter loaded audit events")}
                placeholder={copy("Filter action, actor, target or date")}
                placeholderTextColor={colors.textMuted}
                value={filter}
                onChangeText={setFilter}
                maxLength={128}
                style={{
                  minHeight: 44,
                  padding: 10,
                  color: colors.textPrimary,
                }}
              />
              <Text style={styles.meta}>
                {copy("Filters apply to this loaded page.")}
              </Text>
              <View style={styles.heroCard}>
                <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
                  <Text style={styles.heroCaption}>
                    <TranslatedText text={"INV-8 & SEC-29"} />
                  </Text>
                  <StatusPill
                    label={copy("Append-only")}
                    tone="emerald"
                    icon="shield-check"
                  />
                </View>
                <Text style={styles.heroTitle}>
                  {items.length} {copy("Audited Events")}
                </Text>
                <Text style={styles.heroSub}>
                  {copy(
                    "Every human and agent action is permanently recorded with actor, target, and request correlation.",
                  )}
                </Text>
              </View>
            </View>
          }
          refreshControl={
            <RefreshControl
              refreshing={!isPreview && auditQuery.isRefetching}
              onRefresh={() => void auditQuery.refetch()}
              tintColor={colors.ink}
            />
          }
          ListEmptyComponent={
            <EmptyCard icon="clock" message={copy("No audit entries yet.")} />
          }
          ListFooterComponent={
            !isPreview && auditQuery.data?.next_cursor ? (
              <Pressable
                onPress={() => setCursor(auditQuery.data?.next_cursor ?? null)}
                accessibilityRole="button"
                style={styles.loadMoreBtn}
              >
                <Text style={styles.loadMoreText}>{t.loadMore}</Text>
              </Pressable>
            ) : undefined
          }
          renderItem={({ item }) => (
            <View style={[styles.card, glassCardSubtle]}>
              <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
                <View style={[styles.actionRow, isRtl && styles.rowRtl]}>
                  <View style={styles.dotCircle}>
                    <AppIcon
                      name="check"
                      size={10}
                      color={colors.textOnPrimary}
                      strokeWidth={3}
                    />
                  </View>
                  <Text style={styles.action}>{item.action}</Text>
                </View>
                <Text style={styles.seq}>#{item.sequence ?? item.id}</Text>
              </View>
              <Text style={styles.meta}>
                <TranslatedText text={"Target:"} trailing />
                {formatCodeLtr(item.target_id)}{" "}
                <TranslatedText text={"· Actor:"} leading trailing />
                {item.actor_id}
              </Text>
              <Text style={styles.subMeta}>
                {item.created_at}
                {item.request_id ? ` · ${item.request_id}` : ""}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: expanded === item.id }}
                style={{ minHeight: 44, justifyContent: "center" }}
                onPress={() =>
                  setExpanded((current) => (current === item.id ? "" : item.id))
                }
              >
                <Text style={styles.meta}>{copy("Audit details")}</Text>
              </Pressable>
              {expanded === item.id && (
                <Text selectable style={styles.subMeta}>
                  {isRtl ? "درخواست کا فنگر پرنٹ" : "Input fingerprint"}:{" "}
                  {item.input_hash ??
                    (isRtl
                      ? "پرانے واقعات کے لیے دستیاب نہیں"
                      : "Unavailable for older events")}
                  {"\n"}
                  {isRtl ? "درج شدہ نتیجہ" : "Recorded output"}: {item.action}
                  {item.input_summary &&
                    `\n${isRtl ? "درخواست کی نوعیت" : "Request context"}: ${item.input_summary.actor_role} / ${item.input_summary.execution}`}
                  {item.output_summary &&
                    `\n${isRtl ? "متعلقہ ریکارڈ" : "Result record"}: ${item.output_summary.record_kind} / v${item.output_summary.record_version ?? "—"}`}
                  {item.output_summary?.order_status &&
                    `\n${isRtl ? "آرڈر کی حالت" : "Order status"}: ${item.output_summary.order_status}`}
                  {item.output_summary?.payment_status &&
                    `\n${isRtl ? "ادائیگی کی حالت" : "Payment status"}: ${item.output_summary.payment_status}`}
                  {item.output_summary?.job_status &&
                    `\n${isRtl ? "کام کی حالت" : "Task status"}: ${item.output_summary.job_status}`}
                  {"\n"}
                  {isRtl ? "تعلق" : "Correlation"}: {item.correlation_id ?? "-"}
                  {"\n"}
                  {isRtl ? "عمل" : "Run"}: {item.run_id ?? "-"}
                  {"\n"}
                  {isRtl ? "پہلے کی حالت" : "Before"}: {item.before_hash ?? "-"}
                  {"\n"}
                  {isRtl ? "بعد کی حالت" : "After"}: {item.after_hash ?? "-"}
                  {"\n"}
                  {isRtl
                    ? "نجی پیغامات اور ذاتی تفصیلات مخفی ہیں۔"
                    : "Message bodies and private details are redacted."}
                </Text>
              )}
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  filterInput: {
    minHeight: touchTarget.minHeight,
    padding: 10,
    color: colors.textPrimary,
  },
  safe: { flex: 1, backgroundColor: colors.bg },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  rowRtl: { flexDirection: "row-reverse" },
  backBtn: {
    minWidth: touchTarget.minWidth,
    minHeight: touchTarget.minHeight,
    alignItems: "center",
    justifyContent: "center",
  },
  navTitle: { ...typography.screenTitle, color: colors.textPrimary },
  pad: { paddingHorizontal: spacing.screen, gap: spacing.sm },
  listContent: {
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.xl,
    gap: 10,
  },
  heroCard: {
    backgroundColor: colors.ink,
    borderRadius: radius.xl,
    padding: 20,
    gap: 6,
  },
  heroCaption: { ...typography.caption, color: colors.textOnDarkMuted },
  heroTitle: { ...typography.heroTitle, color: colors.textOnPrimary },
  heroSub: {
    ...typography.caption,
    color: colors.textOnDarkMuted,
    lineHeight: 18,
  },
  card: {
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: 5,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
  },
  dotCircle: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  action: {
    ...typography.cardTitle,
    fontWeight: "700",
    color: colors.textPrimary,
    flex: 1,
  },
  seq: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.textSecondary,
  },
  meta: { ...typography.caption, color: colors.textSecondary },
  subMeta: { ...typography.micro, color: colors.textMuted },
  loadMoreBtn: {
    marginTop: spacing.xs,
    minHeight: touchTarget.minHeight,
    borderRadius: radius.pill,
    backgroundColor: colors.tray,
    alignItems: "center",
    justifyContent: "center",
  },
  loadMoreText: {
    ...typography.bodyMedium,
    fontWeight: "600",
    color: colors.ink,
  },
});
