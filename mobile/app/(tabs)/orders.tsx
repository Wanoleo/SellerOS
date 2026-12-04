import { TranslatedText } from "../../src/components/TranslatedText";
import {
  formatOrderCode,
  formatOrderStatusLabel,
  formatPaymentStatusShort,
} from "../../src/utils/displayLabels";
import { useDisplayNames } from "../../src/state/useDisplayNames";
import { useAppActive } from "../../src/state/useAppActive";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiError } from "../../src/api/client";
import { AppHeader } from "../../src/components/AppHeader";
import { AppIcon } from "../../src/components/AppIcon";
import { OrderTrustStepper } from "../../src/components/OrderTrustStepper";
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
import {
  buttonHoverLift,
  glassCardHover,
  glassCardSubtle,
} from "../../src/theme/glass";
import {
  colors,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../../src/theme/tokens";
import { formatPkr } from "../../src/utils/money";

type OrderFilter =
  "all" | "held" | "ready" | "approved" | "dispatched" | "delivered";

export default function OrdersScreen() {
  const appActive = useAppActive();
  const router = useRouter();
  const params = useLocalSearchParams<{ filter?: string }>();
  const { t, isRtl, copy } = useI18n();
  const { mode, sellerId, isOffline, apiClient } = useSession();
  const preview = usePreviewStore();
  const directory = useDisplayNames();

  const [queryText, setQueryText] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<OrderFilter | null>(
    null,
  );
  const [cursor, setCursor] = useState<string | null>(null);

  const paramFilter: OrderFilter =
    params.filter === "held" ||
    params.filter === "ready" ||
    params.filter === "dispatched" ||
    params.filter === "approved" ||
    params.filter === "delivered"
      ? params.filter
      : "all";
  const filter: OrderFilter = selectedFilter ?? paramFilter;

  const isPreview = mode === "preview";

  const ordersQuery = useQuery({
    queryKey: ["seller", sellerId, "orders", "list", cursor],
    queryFn: () => apiClient.listOrders({ limit: 25, cursor }),
    enabled: !isPreview && !isOffline,
    refetchInterval: appActive && !isPreview && !isOffline ? 25_000 : false,
  });

  const orders = useMemo(
    () => (isPreview ? preview.orders : (ordersQuery.data?.items ?? [])),
    [isPreview, preview.orders, ordersQuery.data?.items],
  );

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter === "held" && !orderNeedsPaymentReview(o)) return false;
      if (filter === "ready" && o.status !== "READY_FOR_APPROVAL") {
        return false;
      }
      if (filter === "dispatched" && o.status !== "DISPATCHED") {
        return false;
      }
      if (filter === "approved" && o.status !== "APPROVED") return false;
      if (filter === "delivered" && o.status !== "DELIVERED") return false;
      if (!q) return true;
      const customerName = isPreview
        ? (directory.customerNames[o.customer_id] ?? o.customer_id)
        : (directory.customerNames[o.customer_id] ??
          `Customer ${o.customer_id.slice(0, 8)}`);
      return (
        o.id.toLowerCase().includes(q) || customerName.toLowerCase().includes(q)
      );
    });
  }, [orders, filter, queryText, isPreview, directory.customerNames]);

  const error = !isPreview ? (ordersQuery.error as ApiError | null) : null;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <AppHeader
        titleOverride={t.ordersTitle}
        rightAction={
          <Pressable
            onPress={() => router.push("/order/new")}
            accessibilityRole="button"
            accessibilityLabel={copy("Create new order")}
            style={({ hovered, pressed }) => [
              styles.newOrderBtn,
              hovered && buttonHoverLift,
              pressed && styles.pressed,
            ]}
          >
            <AppIcon
              name="plus"
              size={15}
              color={colors.textOnPrimary}
              strokeWidth={2.4}
            />
            <Text style={styles.newOrderBtnText}>
              <TranslatedText text={"New"} />
            </Text>
          </Pressable>
        }
      />

      <View style={styles.topSection}>
        <Text
          style={[
            { ...typography.caption, color: colors.textSecondary },
            isRtl && styles.textRtl,
          ]}
        >
          {isRtl
            ? "تلاش اور فلٹرز صرف لوڈ شدہ صفحے کے ریکارڈز پر لاگو ہوتے ہیں۔"
            : "Search and filters apply to the loaded page."}
        </Text>
        <ModeAndStatusBanners isPreview={isPreview} isOffline={isOffline} />

        <View style={[styles.searchPill, isRtl && styles.rowRtl]}>
          <AppIcon name="search" size={17} color={colors.textSecondary} />
          <TextInput
            value={queryText}
            onChangeText={setQueryText}
            placeholder={t.searchOrders}
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, isRtl && styles.textRtl]}
          />
          <Pressable
            onPress={() =>
              setSelectedFilter((prev) => (prev === "held" ? "all" : "held"))
            }
            accessibilityRole="button"
            accessibilityLabel={t.filterHeld}
            style={styles.filterCircle}
          >
            <AppIcon name="sliders" size={16} color={colors.textOnPrimary} />
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.chipsRow, isRtl && styles.rowRtl]}
        >
          {(
            [
              { id: "all", label: t.filterAll },
              { id: "held", label: t.filterHeld },
              { id: "ready", label: t.dispatchReadyForApproval },
              { id: "approved", label: t.dispatchApproved },
              { id: "dispatched", label: t.dispatchDispatched },
              { id: "delivered", label: t.dispatchDelivered },
            ] as const
          ).map((chip) => {
            const active = filter === chip.id;
            return (
              <Pressable
                key={chip.id}
                onPress={() => setSelectedFilter(chip.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {error ? (
        <View style={styles.pad}>
          <ErrorCard
            message={error.message}
            requestId={error.requestId}
            onRetry={() => void ordersQuery.refetch()}
          />
        </View>
      ) : null}

      {!isPreview && ordersQuery.isLoading ? (
        <View style={styles.pad}>
          <SkeletonBlock height={130} />
          <SkeletonBlock height={130} />
        </View>
      ) : (
        <FlatList
          showsVerticalScrollIndicator={false}
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={!isPreview && ordersQuery.isRefetching}
              onRefresh={() => void ordersQuery.refetch()}
              tintColor={colors.ink}
            />
          }
          ListEmptyComponent={<EmptyCard icon="package" message={t.noOrders} />}
          ListFooterComponent={
            !isPreview && ordersQuery.data?.next_cursor ? (
              <Pressable
                onPress={() => setCursor(ordersQuery.data?.next_cursor ?? null)}
                accessibilityRole="button"
                style={styles.loadMoreBtn}
              >
                <Text style={styles.loadMoreText}>{t.loadMore}</Text>
              </Pressable>
            ) : undefined
          }
          renderItem={({ item }) => {
            const customerName = isPreview
              ? (directory.customerNames[item.customer_id] ?? item.customer_id)
              : (directory.customerNames[item.customer_id] ??
                `Customer ${item.customer_id.slice(0, 8)}`);
            const firstItem = item.items[0];
            const firstItemName = firstItem
              ? isPreview
                ? (directory.productNames[firstItem.product_id] ??
                  firstItem.product_id)
                : (directory.productNames[firstItem.product_id] ??
                  `Product ${firstItem.product_id.slice(0, 8)}`)
              : "";

            return (
              <Pressable
                onPress={() =>
                  router.push(`/order/${encodeURIComponent(item.id)}`)
                }
                accessibilityRole="button"
                style={({ hovered, pressed }) => [
                  styles.card,
                  glassCardSubtle,
                  hovered && glassCardHover,
                  pressed && styles.pressed,
                ]}
              >
                <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
                  <View>
                    <Text style={styles.mutedCaption}>
                      {t.orderHeader} · {formatOrderStatusLabel(item.status)}
                    </Text>
                    <Text style={styles.orderCode}>
                      {formatOrderCode(item.id)}
                    </Text>
                  </View>
                  <StatusPill
                    label={formatPaymentStatusShort(item.payment_status)}
                    tone={paymentStatusTone(item.payment_status)}
                  />
                </View>

                <View style={[styles.twoCol, isRtl && styles.rowRtl]}>
                  <View style={styles.flex}>
                    <Text style={styles.mutedCaption}>{t.customerLabel}:</Text>
                    <Text style={styles.customer} numberOfLines={1}>
                      {customerName}
                    </Text>
                    {firstItem ? (
                      <Text style={styles.itemSummary} numberOfLines={1}>
                        {firstItemName} × {firstItem.quantity}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.rightCol}>
                    <Text style={styles.mutedCaption}>{t.totalLabel}:</Text>
                    <Text style={styles.total}>
                      {formatPkr(item.total_paisa)}
                    </Text>
                  </View>
                </View>

                <OrderTrustStepper order={item} compact />
              </Pressable>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  flex: {
    flex: 1,
  },
  topSection: {
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  newOrderBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: colors.ink,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    minHeight: touchTarget.minHeight,
  },
  newOrderBtnText: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.textOnPrimary,
  },
  rowRtl: {
    flexDirection: "row-reverse",
  },
  textRtl: {
    textAlign: "right",
  },
  searchPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    minHeight: 50,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingLeft: spacing.md,
    paddingRight: 6,
  },
  searchInput: {
    flex: 1,
    ...typography.body,
    color: colors.textPrimary,
  },
  filterCircle: {
    width: touchTarget.minWidth,
    height: touchTarget.minHeight,
    borderRadius: 22,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  chipsRow: {
    flexDirection: "row",
    gap: spacing.xs,
  },
  chip: {
    minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.tray,
    alignItems: "center",
    justifyContent: "center",
  },
  chipActive: {
    backgroundColor: colors.ink,
  },
  chipText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: "600",
  },
  chipTextActive: {
    color: colors.textOnPrimary,
  },
  pad: {
    paddingHorizontal: spacing.screen,
    gap: spacing.sm,
  },
  listContent: {
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.xs,
    paddingBottom: spacing.lg,
    gap: spacing.sm,
  },
  card: {
    backgroundColor: colors.tray,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg + 2,
    padding: spacing.md + 2,
    gap: spacing.sm + 2,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.xs,
  },
  twoCol: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  rightCol: {
    alignItems: "flex-end",
  },
  mutedCaption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  orderCode: {
    ...typography.sectionTitle,
    color: colors.textPrimary,
  },
  customer: {
    ...typography.cardTitle,
    color: colors.textPrimary,
    marginTop: 2,
  },
  itemSummary: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  total: {
    ...typography.sectionTitle,
    color: colors.textPrimary,
    marginTop: 2,
  },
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
    color: colors.ink,
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.8,
  },
});
