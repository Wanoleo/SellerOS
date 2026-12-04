import { handoffReasonLabel } from "../../src/utils/displayLabels";
import { useDisplayNames } from "../../src/state/useDisplayNames";
import { useAppActive } from "../../src/state/useAppActive";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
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
import { AppHeader } from "../../src/components/AppHeader";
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
import { PreviewConversationItem } from "../../src/preview/fixtures";
import { useSession } from "../../src/state/sessionContext";
import { glassCardHover, glassCardSubtle } from "../../src/theme/glass";
import {
  colors,
  getAvatarPalette,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../../src/theme/tokens";

type InboxFilter = "all" | "unread" | "review";

export default function InboxScreen() {
  const appActive = useAppActive();
  const router = useRouter();
  const { t, locale, isRtl, copy } = useI18n();
  const { mode, sellerId, isOffline, apiClient } = useSession();
  const preview = usePreviewStore();
  const directory = useDisplayNames();

  const [queryText, setQueryText] = useState("");
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [cursor, setCursor] = useState<string | null>(null);

  const isPreview = mode === "preview";

  const conversationsQuery = useQuery({
    queryKey: ["seller", sellerId, "conversations", cursor],
    queryFn: () => apiClient.listConversations({ limit: 25, cursor }),
    enabled: !isPreview && !isOffline,
    refetchInterval: appActive && !isPreview && !isOffline ? 25_000 : false,
  });

  const normalizedItems: PreviewConversationItem[] = useMemo(() => {
    if (isPreview) {
      return preview.conversations;
    }
    const items = conversationsQuery.data?.items ?? [];
    return items.map((conv) => {
      const label =
        directory.customerNames[conv.customer_id] ??
        `Customer ${conv.customer_id.slice(0, 8)}`;
      const initials = label.slice(0, 2).toUpperCase();
      let timeLabel = "";
      try {
        timeLabel = new Date(conv.ts).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });
      } catch {
        timeLabel = conv.ts;
      }
      const handoff = handoffReasonLabel(conv.handoff_reason, locale);
      return {
        conversation: conv,
        customerName: label,
        initials,
        previewText: handoff
          ? handoff
          : conv.simulated
            ? `${t.simulatedChannelTag} · ${conv.channel}`
            : conv.channel,
        timeLabel,
        unread: false,
        needsReview: Boolean(conv.human_takeover || conv.handoff_reason),
        verified: false,
        linkedOrderId: conv.sales_order_id ?? null,
      };
    });
  }, [
    isPreview,
    preview.conversations,
    conversationsQuery.data?.items,
    t.simulatedChannelTag,
    directory.customerNames,
    locale,
  ]);

  const unreadCount = normalizedItems.filter((i) => i.unread).length;
  const reviewCount = normalizedItems.filter((i) => i.needsReview).length;

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return normalizedItems.filter((item) => {
      if (filter === "unread" && !item.unread) return false;
      if (filter === "review" && !item.needsReview) return false;
      if (!q) return true;
      return (
        item.customerName.toLowerCase().includes(q) ||
        item.previewText.toLowerCase().includes(q) ||
        item.conversation.id.toLowerCase().includes(q)
      );
    });
  }, [normalizedItems, filter, queryText]);

  const error = !isPreview
    ? (conversationsQuery.error as ApiError | null)
    : null;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <AppHeader
        titleOverride={t.inboxTitle}
        rightAction={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={copy("Start conversation")}
            onPress={() => router.push("/chat/new")}
            style={{
              minWidth: 44,
              minHeight: 44,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <AppIcon name="plus" size={22} color={colors.ink} />
          </Pressable>
        }
      />

      <View style={styles.topSection}>
        <ModeAndStatusBanners isPreview={isPreview} isOffline={isOffline} />

        {/* Pill Search Bar with Circular Black Filter Toggle */}
        <View style={[styles.searchPill, isRtl && styles.rowRtl]}>
          <AppIcon name="search" size={17} color={colors.textSecondary} />
          <TextInput
            value={queryText}
            onChangeText={setQueryText}
            placeholder={t.searchConversations}
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, isRtl && styles.textRtl]}
            accessibilityLabel={t.searchConversations}
          />
          <Pressable
            onPress={() =>
              setFilter((prev) => (prev === "review" ? "all" : "review"))
            }
            accessibilityRole="button"
            accessibilityLabel={t.filterNeedsReview}
            style={styles.filterCircle}
          >
            <AppIcon name="sliders" size={16} color={colors.textOnPrimary} />
          </Pressable>
        </View>

        <View style={[styles.chipsRow, isRtl && styles.rowRtl]}>
          {(
            [
              { id: "all", label: t.filterAll, count: null },
              { id: "unread", label: t.filterUnread, count: unreadCount },
              { id: "review", label: t.filterNeedsReview, count: reviewCount },
            ] as const
          ).map((chip) => {
            const active = filter === chip.id;
            return (
              <Pressable
                key={chip.id}
                onPress={() => setFilter(chip.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {chip.label}
                  {chip.count !== null && chip.count > 0
                    ? `  ${chip.count}`
                    : ""}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {error ? (
        <View style={styles.pad}>
          <ErrorCard
            message={error.message}
            requestId={error.requestId}
            onRetry={() => void conversationsQuery.refetch()}
          />
        </View>
      ) : null}

      {!isPreview && conversationsQuery.isLoading ? (
        <View style={styles.pad}>
          <SkeletonBlock height={78} />
          <SkeletonBlock height={78} />
          <SkeletonBlock height={78} />
        </View>
      ) : (
        <FlatList
          showsVerticalScrollIndicator={false}
          data={filtered}
          keyExtractor={(item) => item.conversation.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={!isPreview && conversationsQuery.isRefetching}
              onRefresh={() => void conversationsQuery.refetch()}
              tintColor={colors.ink}
            />
          }
          ListEmptyComponent={
            <EmptyCard icon="message-circle" message={t.noConversations} />
          }
          ListFooterComponent={
            !isPreview && conversationsQuery.data?.next_cursor ? (
              <Pressable
                onPress={() =>
                  setCursor(conversationsQuery.data?.next_cursor ?? null)
                }
                accessibilityRole="button"
                style={styles.loadMoreBtn}
              >
                <Text style={styles.loadMoreText}>{t.loadMore}</Text>
              </Pressable>
            ) : undefined
          }
          renderItem={({ item }) => {
            const avatarTone = getAvatarPalette(item.customerName);
            return (
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/chat/[id]",
                    params: {
                      id: item.conversation.id,
                      customerName: item.customerName,
                      orderId: item.linkedOrderId ?? "",
                    },
                  })
                }
                accessibilityRole="button"
                style={({ hovered, pressed }) => [
                  styles.cardRow,
                  glassCardSubtle,
                  isRtl && styles.rowRtl,
                  hovered && glassCardHover,
                  pressed && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.avatar,
                    {
                      backgroundColor: avatarTone.bg,
                      borderColor: avatarTone.border,
                    },
                  ]}
                >
                  <Text style={[styles.avatarText, { color: avatarTone.text }]}>
                    {item.initials}
                  </Text>
                </View>

                <View style={styles.flex}>
                  <View style={[styles.rowTop, isRtl && styles.rowRtl]}>
                    <Text style={styles.name} numberOfLines={1}>
                      {item.customerName}
                    </Text>
                    <View style={[styles.timeWrap, isRtl && styles.rowRtl]}>
                      {item.unread ? <View style={styles.unreadDot} /> : null}
                      <Text style={styles.time}>{item.timeLabel}</Text>
                    </View>
                  </View>

                  <View style={[styles.rowBottom, isRtl && styles.rowRtl]}>
                    <Text
                      style={[styles.preview, isRtl && styles.textRtl]}
                      numberOfLines={1}
                    >
                      {item.previewText}
                    </Text>
                    {item.conversation.human_takeover ? (
                      <StatusPill
                        label={isRtl ? "سیلر کنٹرول" : "Seller takeover"}
                        tone="amber"
                      />
                    ) : item.needsReview ? (
                      <StatusPill label={t.paymentNeedsReview} tone="amber" />
                    ) : item.verified ? (
                      <StatusPill label={t.paymentVerified} tone="emerald" />
                    ) : null}
                  </View>
                </View>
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
    flexWrap: "wrap",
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
  listContent: {
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.xs,
    paddingBottom: spacing.lg,
    gap: spacing.xs + 2,
  },
  pad: {
    paddingHorizontal: spacing.screen,
    gap: spacing.sm,
  },
  cardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    backgroundColor: colors.tray,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    minHeight: 74,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    ...typography.bodyMedium,
    fontWeight: "700",
  },
  rowTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.xs,
    marginBottom: 4,
  },
  name: {
    ...typography.cardTitle,
    color: colors.textPrimary,
    flex: 1,
  },
  timeWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.ink,
  },
  time: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  rowBottom: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.xs,
  },
  preview: {
    ...typography.body,
    color: colors.textSecondary,
    flex: 1,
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
    opacity: 0.78,
  },
});
