import { TranslatedText } from "../../src/components/TranslatedText";
import {
  formatOrderCode,
  formatOrderStatusLabel,
  formatPaymentModeLabel,
} from "../../src/utils/displayLabels";
import { useDisplayNames } from "../../src/state/useDisplayNames";

import { useAppActive } from "../../src/state/useAppActive";

import { useQuery } from "@tanstack/react-query";

import { useRouter } from "expo-router";

import React, { useMemo, useState } from "react";

import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { SafeAreaView } from "react-native-safe-area-context";

import { ApiError } from "../../src/api/client";

import { AppHeader } from "../../src/components/AppHeader";
import { DailyBrief } from "../../src/components/DailyBrief";

import { AppIcon } from "../../src/components/AppIcon";

import { OrderTrustStepper } from "../../src/components/OrderTrustStepper";

import { OverviewCharts } from "../../src/components/OverviewCharts";

import {
  EmptyCard,
  ErrorCard,
  ModeAndStatusBanners,
  SkeletonBlock,
} from "../../src/components/StateViews";

import { StatusPill } from "../../src/components/StatusPill";

import {
  orderNeedsPaymentReview,
  paymentStatusTone,
} from "../../src/domain/guards";

import { useI18n } from "../../src/i18n/context";

import { usePreviewStore } from "../../src/preview/PreviewDataStore";

import { useSession } from "../../src/state/sessionContext";

import { glassCardHover } from "../../src/theme/glass";

import {
  colors,
  getAvatarPalette,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../../src/theme/tokens";

import { formatPkr } from "../../src/utils/money";

export default function OverviewScreen() {
  const appActive = useAppActive();

  const router = useRouter();

  const { t, isRtl } = useI18n();

  const {
    mode,
    sellerId,
    isOffline,
    lastUpdatedAt,
    apiClient,
    markUpdatedNow,
  } = useSession();

  const preview = usePreviewStore();

  const directory = useDisplayNames();

  const [hideSalesAmount, setHideSalesAmount] = useState(false);

  const isPreview = mode === "preview";

  const metricsQuery = useQuery({
    queryKey: ["seller", sellerId, "metrics"],

    queryFn: async () => {
      const res = await apiClient.getMetrics();

      markUpdatedNow();

      return res;
    },

    enabled: !isPreview && !isOffline,

    refetchInterval: appActive && !isPreview && !isOffline ? 30_000 : false,
  });

  const ordersQuery = useQuery({
    queryKey: ["seller", sellerId, "orders", "today"],

    queryFn: () => apiClient.listOrders({ limit: 20 }),

    enabled: !isPreview && !isOffline,

    refetchInterval: appActive && !isPreview && !isOffline ? 30_000 : false,
  });

  const metrics = isPreview ? preview.metrics : metricsQuery.data;

  const customerMap = directory.customerNames;

  const productMap = directory.productNames;

  const orders = useMemo(
    () => (isPreview ? preview.orders : (ordersQuery.data?.items ?? [])),

    [isPreview, preview.orders, ordersQuery.data?.items],
  );

  const reviewCount = useMemo(() => {
    if (metrics) return metrics.held_count;

    return orders.filter(orderNeedsPaymentReview).length;
  }, [metrics, orders]);

  const heldValuePaisa = useMemo(() => {
    if (metrics) return metrics.held_value_paisa;

    return orders

      .filter(orderNeedsPaymentReview)

      .reduce((sum, o) => sum + o.total_paisa, 0);
  }, [metrics, orders]);

  const readyToPackCount =
    metrics?.counts_by_status.READY_FOR_APPROVAL ??
    orders.filter((o) => o.status === "READY_FOR_APPROVAL").length;

  const approvedCount =
    metrics?.counts_by_status.APPROVED ??
    orders.filter((o) => o.status === "APPROVED").length;

  const formatPaymentPillLabel = (status: string) => {
    switch (status) {
      case "VERIFIED":
        return t.paymentVerified;
      case "CONFLICT":
        return t.paymentConflict;
      case "NOT_REQUIRED":
        return t.paymentNotRequired;
      case "AWAITING":
        return t.paymentAwaiting;
      case "REJECTED":
        return t.paymentRejected;
      default:
        return t.paymentNeedsReview;
    }
  };

  const priorityOrder = useMemo(() => {
    return (
      orders.find(orderNeedsPaymentReview) ??
      orders.find((o) => o.status === "READY_FOR_APPROVAL") ??
      null
    );
  }, [orders]);

  const recentOrders = useMemo(() => {
    const list = priorityOrder
      ? orders.filter((o) => o.id !== priorityOrder.id)
      : orders;

    return list.slice(0, 4);
  }, [orders, priorityOrder]);

  const isLoading =
    !isPreview && (metricsQuery.isLoading || ordersQuery.isLoading);

  const queryError = !isPreview
    ? ((metricsQuery.error ?? ordersQuery.error) as ApiError | null)
    : null;

  const onRefresh = () => {
    if (isPreview) {
      markUpdatedNow();

      return;
    }

    void metricsQuery.refetch();

    void ordersQuery.refetch();
  };

  const updatedLabel = useMemo(() => {
    if (!lastUpdatedAt) return "";

    try {
      return new Date(lastUpdatedAt).toLocaleTimeString([], {
        hour: "2-digit",

        minute: "2-digit",
      });
    } catch {
      return "";
    }
  }, [lastUpdatedAt]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <AppHeader />

      <ScrollView
        showsVerticalScrollIndicator={false}

        contentContainerStyle={styles.content}

        refreshControl={
          <RefreshControl
            refreshing={
              !isPreview &&
              (metricsQuery.isRefetching || ordersQuery.isRefetching)
            }

            onRefresh={onRefresh}

            tintColor={colors.ink}
          />
        }
      >
        <DailyBrief />
        <ModeAndStatusBanners
          isOffline={isOffline}

          isStale={
            !isPreview &&
            (metricsQuery.isStale || ordersQuery.isStale) &&
            !isLoading
          }
        />

        {queryError ? (
          <ErrorCard
            message={queryError.message}

            requestId={queryError.requestId}

            onRetry={onRefresh}
          />
        ) : null}

        {/* Executive Obsidian Financial Card */}

        <View style={styles.heroCard}>
          <View pointerEvents="none" style={styles.heroAmbientOrb} />

          <View style={[styles.heroTopRow, isRtl && styles.rowRtl]}>
            <View style={styles.flex}>
              <Text style={[styles.heroEyebrow, isRtl && styles.textRtl]}>
                {isRtl
                  ? "تصدیق شدہ مکمل آمدنی · ڈیلیور شدہ آرڈرز"
                  : "VERIFIED FULFILLED REVENUE"}
              </Text>

              <View
                style={[
                  styles.balanceRow,
                  { marginTop: 4, marginBottom: 2 },
                  isRtl && styles.rowRtl,
                ]}
              >
                <Text
                  style={styles.balanceValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {hideSalesAmount
                    ? "Rs ******"
                    : formatPkr(metrics?.fulfilled_revenue_paisa ?? 0)}
                </Text>

                <Pressable
                  onPress={() => setHideSalesAmount((v) => !v)}

                  accessibilityRole="button"

                  accessibilityLabel={
                    hideSalesAmount
                      ? "Show fulfilled sales"
                      : "Hide fulfilled sales"
                  }

                  style={({ hovered }) => [
                    styles.eyeBtn,
                    hovered && styles.eyeBtnHover,
                  ]}
                >
                  <AppIcon
                    name={hideSalesAmount ? "eye-off" : "eye"}

                    size={17}

                    color={colors.textOnDarkMuted}
                  />
                </Pressable>
              </View>
            </View>

            <Pressable
              onPress={() => router.push("/more/records")}

              accessibilityRole="button"

              style={({ hovered, pressed }) => [
                styles.recordsBtn,

                hovered && styles.recordsBtnHover,

                pressed && styles.pressed,
              ]}
            >
              <AppIcon
                name="file-spreadsheet"
                size={13}
                color={colors.textOnPrimary}
              />

              <Text style={styles.recordsBtnText}>
                <TranslatedText text={"Records"} />
              </Text>
            </Pressable>
          </View>

          <View style={styles.heroHairline} />

          {/* 3-Column Interactive Breakdown Strip */}

          <View style={[styles.heroLedgerRow, isRtl && styles.rowRtl]}>
            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/(tabs)/orders",
                  params: { filter: "held" },
                })
              }

              accessibilityRole="button"

              style={({ hovered, pressed }) => [
                styles.ledgerCol,

                hovered && styles.ledgerColHover,

                pressed && styles.pressed,
              ]}
            >
              <View style={[styles.ledgerLabelRow, isRtl && styles.rowRtl]}>
                <View
                  style={[styles.statusDot, { backgroundColor: "#F59E0B" }]}
                />

                <Text style={styles.ledgerLabel}>
                  {isRtl ? "ادائیگی جائزہ" : "Payment review"}
                </Text>
              </View>

              <Text style={styles.ledgerValue} numberOfLines={1}>
                {hideSalesAmount ? "Rs ****" : formatPkr(heldValuePaisa)}
              </Text>

              <Text style={styles.ledgerMeta}>
                {isRtl
                  ? `${reviewCount} مطابقت درکار`
                  : `${reviewCount} need match`}
              </Text>
            </Pressable>

            <View style={styles.ledgerVLine} />

            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/(tabs)/orders",
                  params: { filter: "ready" },
                })
              }

              accessibilityRole="button"

              style={({ hovered, pressed }) => [
                styles.ledgerCol,

                hovered && styles.ledgerColHover,

                pressed && styles.pressed,
              ]}
            >
              <View style={[styles.ledgerLabelRow, isRtl && styles.rowRtl]}>
                <View
                  style={[styles.statusDot, { backgroundColor: "#10B981" }]}
                />

                <Text style={styles.ledgerLabel}>
                  {isRtl ? "منظوری کا انتظار" : "Awaiting approval"}
                </Text>
              </View>

              <Text style={styles.ledgerValue}>
                {readyToPackCount} {readyToPackCount === 1 ? "order" : "orders"}
              </Text>

              <Text style={styles.ledgerMeta}>
                {isRtl ? "آپ کا فیصلہ" : "Seller approval"}
              </Text>
            </Pressable>

            <View style={styles.ledgerVLine} />

            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/(tabs)/orders",
                  params: { filter: "approved" },
                })
              }

              accessibilityRole="button"

              style={({ hovered, pressed }) => [
                styles.ledgerCol,

                hovered && styles.ledgerColHover,

                pressed && styles.pressed,
              ]}
            >
              <View style={[styles.ledgerLabelRow, isRtl && styles.rowRtl]}>
                <View
                  style={[styles.statusDot, { backgroundColor: "#60A5FA" }]}
                />

                <Text style={styles.ledgerLabel}>
                  {isRtl ? "ڈسپیچ منظور" : "Approved"}
                </Text>
              </View>

              <Text style={styles.ledgerValue}>
                {approvedCount} {approvedCount === 1 ? "order" : "orders"}
              </Text>

              <Text style={styles.ledgerMeta}>
                {isRtl ? "روانگی کے لیے تیار" : "Ready to dispatch"}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Priority Order Card */}

        {!isLoading && priorityOrder ? (
          <View style={styles.section}>
            <View style={[styles.sectionHeader, isRtl && styles.rowRtl]}>
              <Text style={styles.sectionTitle}>{t.focusForToday}</Text>

              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/(tabs)/orders",
                    params: { filter: "held" },
                  })
                }

                accessibilityRole="button"

                style={({ hovered }) => [
                  styles.seeAllBtn,

                  isRtl && styles.rowRtl,

                  hovered && styles.linkHover,
                ]}
              >
                <Text style={styles.seeAllText}>
                  <TranslatedText text={"Queue ("} />
                  {reviewCount})
                </Text>

                <AppIcon
                  name={isRtl ? "arrow-left" : "arrow-right"}

                  size={13}

                  color={colors.textSecondary}
                />
              </Pressable>
            </View>

            <Pressable
              onPress={() =>
                router.push(`/order/${encodeURIComponent(priorityOrder.id)}`)
              }

              accessibilityRole="button"

              style={({ hovered, pressed }) => [
                styles.priorityCard,

                hovered && glassCardHover,

                pressed && styles.pressed,
              ]}
            >
              <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
                <View style={[styles.orderHeadLeft, isRtl && styles.rowRtl]}>
                  <View style={styles.pkgBadge}>
                    <AppIcon
                      name="package"
                      size={16}
                      color={colors.ink}
                      strokeWidth={2}
                    />
                  </View>

                  <View>
                    <Text style={styles.trackingId}>
                      {formatOrderCode(priorityOrder.id)}
                    </Text>

                    <Text style={styles.colSub}>
                      {isPreview
                        ? (customerMap[priorityOrder.customer_id] ??
                          priorityOrder.customer_id)
                        : (directory.customerNames[priorityOrder.customer_id] ??
                          `Customer ${priorityOrder.customer_id.slice(0, 8)}`)}{" "}
                      · {formatPaymentModeLabel(priorityOrder.payment_mode)}
                    </Text>
                  </View>
                </View>

                <View style={styles.rightStack}>
                  <Text style={styles.priorityAmount}>
                    {formatPkr(priorityOrder.total_paisa)}
                  </Text>

                  <StatusPill
                    label={formatPaymentPillLabel(priorityOrder.payment_status)}
                    tone={paymentStatusTone(priorityOrder.payment_status)}
                  />
                </View>
              </View>

              <View style={styles.stepperDivider} />

              <OrderTrustStepper order={priorityOrder} compact />
            </Pressable>
          </View>
        ) : !isLoading ? (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, isRtl && styles.textRtl]}>
              {t.focusForToday}
            </Text>
            <EmptyCard
              icon="shield-check"
              message={
                isRtl
                  ? "اس وقت کوئی فوری ادائیگی کا جائزہ یا سیلر منظوری زیر التواء نہیں۔"
                  : "No urgent payment reviews or seller approvals pending right now."
              }
            />
          </View>
        ) : null}

        {/* Real SVG Donut Gauge & Order Value Curve */}

        {!isLoading ? (
          <OverviewCharts
            metrics={metrics}

            orders={orders}

            onSelectFilter={(selected) =>
              router.push({
                pathname: "/(tabs)/orders",

                params: selected === "all" ? {} : { filter: selected },
              })
            }
          />
        ) : (
          <SkeletonBlock height={172} />
        )}

        {/* Clean Compact Recent Orders List */}

        <View style={styles.section}>
          <View style={[styles.sectionHeader, isRtl && styles.rowRtl]}>
            <Text style={styles.sectionTitle}>{t.recentOrders}</Text>

            <Pressable
              onPress={() => router.push("/(tabs)/orders")}

              accessibilityRole="button"

              style={({ hovered }) => [
                styles.seeAllBtn,

                isRtl && styles.rowRtl,

                hovered && styles.linkHover,
              ]}
            >
              <Text style={styles.seeAllText}>
                <TranslatedText text={"All orders"} />
              </Text>

              <AppIcon
                name={isRtl ? "arrow-left" : "arrow-right"}

                size={13}

                color={colors.textSecondary}
              />
            </Pressable>
          </View>

          {isLoading ? (
            <SkeletonBlock height={110} />
          ) : recentOrders.length === 0 ? (
            <EmptyCard icon="receipt" message={t.noRecentOrders} />
          ) : (
            <View style={styles.recentListCard}>
              {recentOrders.map((order, idx) => {
                const customerName = isPreview
                  ? (customerMap[order.customer_id] ?? order.customer_id)
                  : (directory.customerNames[order.customer_id] ??
                    `Customer ${order.customer_id.slice(0, 8)}`);

                const firstItem = order.items[0];

                const itemLabel = firstItem
                  ? `${
                      isPreview
                        ? (productMap[firstItem.product_id] ??
                          firstItem.product_id)
                        : (directory.productNames[firstItem.product_id] ??
                          `Product ${firstItem.product_id.slice(0, 8)}`)
                    } × ${firstItem.quantity}`
                  : formatOrderStatusLabel(order.status);

                const avatarPalette = getAvatarPalette(customerName);

                const initials = customerName

                  .split(" ")

                  .map((w) => w[0] ?? "")

                  .join("")

                  .slice(0, 2)

                  .toUpperCase();

                const pillLabel = formatPaymentPillLabel(order.payment_status);

                return (
                  <Pressable
                    key={order.id}

                    onPress={() =>
                      router.push(`/order/${encodeURIComponent(order.id)}`)
                    }

                    accessibilityRole="button"

                    style={({ hovered, pressed }) => [
                      styles.recentRow,

                      idx < recentOrders.length - 1 && styles.recentRowDivider,

                      isRtl && styles.rowRtl,

                      hovered && styles.recentRowHover,

                      pressed && styles.pressed,
                    ]}
                  >
                    <View
                      style={[
                        styles.recentAvatar,

                        {
                          backgroundColor: avatarPalette.bg,

                          borderColor: avatarPalette.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.recentAvatarText,
                          { color: avatarPalette.text },
                        ]}
                      >
                        {initials || "OR"}
                      </Text>
                    </View>

                    <View style={styles.flex}>
                      <Text
                        style={[styles.recentCustomer, isRtl && styles.textRtl]}
                        numberOfLines={1}
                      >
                        {customerName}
                      </Text>

                      <Text
                        style={[styles.recentMeta, isRtl && styles.textRtl]}
                        numberOfLines={1}
                      >
                        {formatOrderCode(order.id)} · {itemLabel}
                      </Text>
                    </View>

                    <View style={styles.rightStack}>
                      <Text style={styles.recentAmount}>
                        {formatPkr(order.total_paisa)}
                      </Text>

                      <StatusPill
                        label={pillLabel}

                        tone={paymentStatusTone(order.payment_status)}
                      />
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        {updatedLabel ? (
          <Text style={styles.updatedNote}>
            {t.lastUpdated}: {updatedLabel} · {t.courierSimulatedNote}
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,

    backgroundColor: "#F8F9FB",
  },

  flex: {
    flex: 1,
  },

  content: {
    paddingHorizontal: spacing.screen,

    paddingTop: 6,

    paddingBottom: spacing.lg,

    gap: 14,
  },

  rowRtl: {
    flexDirection: "row-reverse",
  },

  textRtl: {
    textAlign: "right",
  },

  heroCard: {
    backgroundColor: "#0B0D13",

    borderRadius: 22,

    padding: 18,

    gap: 14,

    overflow: "hidden",

    position: "relative",

    ...Platform.select({
      ios: {
        shadowColor: "#0B0D13",

        shadowOffset: { width: 0, height: 12 },

        shadowOpacity: 0.14,

        shadowRadius: 22,
      },

      android: {
        elevation: 6,
      },

      default: {
        boxShadow: "0px 14px 30px rgba(11, 13, 19, 0.14)",
      },
    }),
  },

  heroAmbientOrb: {
    position: "absolute",

    top: -60,

    right: -40,

    width: 170,

    height: 170,

    borderRadius: 85,

    ...Platform.select({
      web: {
        backgroundColor: "rgba(56, 189, 248, 0.16)",

        filter: "blur(48px)",
      } as unknown as object,

      default: {
        backgroundColor: "transparent",
      },
    }),
  },

  heroTopRow: {
    flexDirection: "row",

    alignItems: "flex-start",

    justifyContent: "space-between",

    gap: spacing.sm,
  },

  heroEyebrow: {
    fontSize: 11,

    lineHeight: 16,

    fontWeight: "700",

    letterSpacing: 0.85,

    color: "#8E96A8",
  },

  balanceRow: {
    flexDirection: "row",

    alignItems: "center",

    gap: 6,

    marginTop: 4,
  },

  balanceValue: {
    ...typography.balanceHero,

    fontSize: 26,

    lineHeight: 35,

    color: colors.textOnPrimary,

    flexShrink: 1,
  },

  eyeBtn: {
    width: 34,

    height: 34,

    borderRadius: 17,

    alignItems: "center",

    justifyContent: "center",
  },

  eyeBtnHover: {
    backgroundColor: "rgba(255,255,255,0.1)",
  },

  recordsBtn: {
    flexDirection: "row",

    alignItems: "center",

    gap: 6,

    backgroundColor: "rgba(255, 255, 255, 0.11)",

    borderWidth: 1,

    borderColor: "rgba(255, 255, 255, 0.18)",

    borderRadius: radius.pill,

    paddingHorizontal: 12,

    minHeight: 34,
  },

  recordsBtnHover: {
    backgroundColor: "rgba(255, 255, 255, 0.18)",
  },

  recordsBtnText: {
    ...typography.caption,

    fontWeight: "600",

    color: colors.textOnPrimary,
  },

  heroHairline: {
    height: 1,

    backgroundColor: "rgba(255, 255, 255, 0.09)",
  },

  heroLedgerRow: {
    flexDirection: "row",

    alignItems: "stretch",

    justifyContent: "space-between",
  },

  ledgerCol: {
    flex: 1,

    gap: 2,

    paddingVertical: 4,

    paddingHorizontal: 4,

    borderRadius: 10,
  },

  ledgerColHover: {
    backgroundColor: "rgba(255, 255, 255, 0.06)",
  },

  ledgerVLine: {
    width: 1,

    backgroundColor: "rgba(255, 255, 255, 0.09)",

    marginHorizontal: 6,
  },

  ledgerLabelRow: {
    flexDirection: "row",

    alignItems: "center",

    gap: 5,
  },

  statusDot: {
    width: 6,

    height: 6,

    borderRadius: 3,
  },

  ledgerLabel: {
    fontSize: 11,

    lineHeight: 16,

    fontWeight: "600",

    color: "#9CA3B4",
  },

  ledgerValue: {
    fontSize: 13,

    lineHeight: 19,

    fontWeight: "700",

    color: colors.textOnPrimary,

    marginTop: 1,
  },

  ledgerMeta: {
    fontSize: 11,

    lineHeight: 16,

    color: "#B3BDCD",
  },

  section: {
    gap: 9,
  },

  sectionHeader: {
    flexDirection: "row",

    alignItems: "center",

    justifyContent: "space-between",
  },

  sectionTitle: {
    ...typography.sectionTitle,

    color: colors.textPrimary,
  },

  seeAllBtn: {
    minHeight: touchTarget.minHeight - 12,

    flexDirection: "row",

    alignItems: "center",

    gap: 4,

    paddingHorizontal: 8,

    borderRadius: radius.pill,
  },

  linkHover: {
    backgroundColor: "#ECEEF3",
  },

  seeAllText: {
    ...typography.caption,

    color: colors.textSecondary,

    fontWeight: "600",
  },

  priorityCard: {
    backgroundColor: colors.surface,

    borderRadius: 20,

    borderWidth: 1,

    borderColor: "#E7E9F0",

    padding: 16,

    gap: 13,
  },

  orderHeadLeft: {
    flexDirection: "row",

    alignItems: "center",

    gap: 10,

    flex: 1,
  },

  pkgBadge: {
    width: 38,

    height: 38,

    borderRadius: 11,

    backgroundColor: colors.tray,

    borderWidth: 1,

    borderColor: colors.border,

    alignItems: "center",

    justifyContent: "center",
  },

  stepperDivider: {
    height: 1,

    backgroundColor: colors.border,
  },

  rowBetween: {
    flexDirection: "row",

    alignItems: "center",

    justifyContent: "space-between",

    gap: spacing.sm,
  },

  trackingId: {
    ...typography.cardTitle,

    fontWeight: "700",

    color: colors.textPrimary,
  },

  colSub: {
    ...typography.caption,

    color: colors.textSecondary,

    marginTop: 1,
  },

  rightStack: {
    alignItems: "flex-end",

    gap: 4,
  },

  priorityAmount: {
    ...typography.cardTitle,

    fontWeight: "700",

    color: colors.textPrimary,
  },

  recentListCard: {
    backgroundColor: colors.surface,

    borderRadius: 20,

    borderWidth: 1,

    borderColor: "#E7E9F0",

    overflow: "hidden",
  },

  recentRow: {
    flexDirection: "row",

    alignItems: "center",

    gap: 11,

    paddingHorizontal: 15,

    paddingVertical: 12,
  },

  recentRowDivider: {
    borderBottomWidth: 1,

    borderBottomColor: colors.border,
  },

  recentRowHover: {
    backgroundColor: "#FAFBFD",
  },

  recentAvatar: {
    width: 40,

    height: 40,

    borderRadius: 20,

    borderWidth: 1,

    alignItems: "center",

    justifyContent: "center",
  },

  recentAvatarText: {
    fontSize: 12,

    fontWeight: "700",
  },

  recentCustomer: {
    ...typography.cardTitle,

    fontWeight: "600",

    color: colors.textPrimary,
  },

  recentMeta: {
    ...typography.caption,

    color: colors.textSecondary,

    marginTop: 1,
  },

  recentAmount: {
    ...typography.bodyMedium,

    fontWeight: "700",

    color: colors.textPrimary,
  },

  updatedNote: {
    ...typography.micro,

    color: colors.textMuted,

    textAlign: "center",
  },

  pressed: {
    opacity: 0.78,
  },
});
