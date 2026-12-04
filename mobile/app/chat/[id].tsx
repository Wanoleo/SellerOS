import { TranslatedText } from "../../src/components/TranslatedText";
import { conversationTurns } from "../../../shared/conversation";
import {
  formatOrderCode,
  handoffReasonLabel,
} from "../../src/utils/displayLabels";
import { useDisplayNames } from "../../src/state/useDisplayNames";
import { useAppActive } from "../../src/state/useAppActive";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useLocalSearchParams, useRouter } from "expo-router";

import React, { useMemo, useState } from "react";

import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  ScrollView,
} from "react-native";

import { SafeAreaView } from "react-native-safe-area-context";

import { ApiError } from "../../src/api/client";

import { AppIcon } from "../../src/components/AppIcon";
import { VoiceIntake } from "../../src/components/VoiceIntake";
import { ConversationControl } from "../../src/components/ConversationControl";
import { ProductPhotoIntake } from "../../src/components/ProductPhotoIntake";
import { ConversationCheckout } from "../../src/components/ConversationCheckout";

import {
  ErrorCard,
  ModeAndStatusBanners,
} from "../../src/components/StateViews";

import { StatusPill } from "../../src/components/StatusPill";

import { paymentStatusTone } from "../../src/domain/guards";

import { useI18n } from "../../src/i18n/context";

import { usePreviewStore } from "../../src/preview/PreviewDataStore";

import { useSession } from "../../src/state/sessionContext";

import {
  colors,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../../src/theme/tokens";

import { formatPkr } from "../../src/utils/money";

export default function ChatScreen() {
  const [voiceOpen, setVoiceOpen] = useState(false);
  const appActive = useAppActive();

  const router = useRouter();

  const params = useLocalSearchParams<{
    id?: string;

    customerName?: string;

    orderId?: string;
  }>();

  const conversationId = typeof params.id === "string" ? params.id : "";

  const customerName =
    typeof params.customerName === "string"
      ? params.customerName
      : conversationId;

  const linkedOrderIdParam =
    typeof params.orderId === "string" ? params.orderId : "";

  const { t, locale, isRtl, copy } = useI18n();

  const { mode, sellerId, isOffline, apiClient } = useSession();

  const preview = usePreviewStore();

  const queryClient = useQueryClient();
  const directory = useDisplayNames();

  const [pendingSend, setPendingSend] = useState<{
    text: string;
    client_message_id: string;
  } | null>(null);
  const [draft, setDraft] = useState("");

  const [sendError, setSendError] = useState<string | null>(null);

  const isPreview = mode === "preview";

  const conversationQuery = useQuery({
    queryKey: ["seller", sellerId, "conversation", conversationId],

    queryFn: () => apiClient.getConversation(conversationId),

    enabled: !isPreview && !isOffline && Boolean(conversationId),

    refetchInterval: appActive && !isPreview && !isOffline ? 5000 : false,
  });

  const messagesQuery = useQuery({
    queryKey: ["seller", sellerId, "messages", conversationId],

    queryFn: () => apiClient.listMessages(conversationId, { limit: 50 }),

    enabled: !isPreview && !isOffline && conversationId.length > 0,

    refetchInterval: appActive && !isPreview && !isOffline ? 15_000 : false,
  });

  const messages = useMemo(() => {
    if (isPreview) {
      return preview.messagesByConv[conversationId] ?? [];
    }

    return messagesQuery.data?.items ?? [];
  }, [
    isPreview,
    preview.messagesByConv,
    conversationId,
    messagesQuery.data?.items,
  ]);

  const linkedOrderId = useMemo(() => {
    if (conversationQuery.data?.sales_order_id)
      return conversationQuery.data.sales_order_id;

    if (linkedOrderIdParam) return linkedOrderIdParam;

    const msgWithOrder = [...messages].reverse().find((m) => m.order_id);

    return msgWithOrder?.order_id ?? null;
  }, [linkedOrderIdParam, messages, conversationQuery.data]);

  const linkedPreviewOrder = useMemo(
    () =>
      isPreview && linkedOrderId
        ? preview.orders.find((o) => o.id === linkedOrderId)
        : null,

    [isPreview, linkedOrderId, preview.orders],
  );

  const sendMutation = useMutation({
    mutationFn: async (text: string) => {
      if (isPreview) {
        preview.sendMessagePreview(conversationId, text);

        return;
      }

      const payload = pendingSend ?? {
        text,
        client_message_id: `mob-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      };

      setPendingSend(payload);

      await apiClient.sendMessage(conversationId, {
        type: "text",

        ...payload,
      });
    },

    onSuccess: async () => {
      setPendingSend(null);

      setDraft("");

      setSendError(null);

      if (!isPreview) {
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "messages", conversationId],
        });
      }
    },

    onError: (err) => {
      if (
        err instanceof ApiError &&
        err.status > 0 &&
        err.status < 500 &&
        ![408, 429].includes(err.status)
      )
        setPendingSend(null);

      setSendError(
        err instanceof ApiError ? err.message : "Could not send message.",
      );
    },
  });

  const handleSend = () => {
    const clean = draft.trim();

    if (!clean || sendMutation.isPending) return;

    sendMutation.mutate(clean);
  };

  const handleVoicePress = () => {
    setVoiceOpen((open) => !open);
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      {/* Minimal Header */}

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

        <View style={styles.centerHead}>
          <Text style={styles.navTitle} numberOfLines={1}>
            {conversationQuery.data
              ? (directory.customerNames[conversationQuery.data.customer_id] ??
                `Customer ${conversationQuery.data.customer_id.slice(0, 8)}`)
              : customerName}
          </Text>

          <Text style={styles.navSub}>
            {t.simulatedChannelTag}
            {conversationQuery.data?.handoff_reason
              ? ` · ${handoffReasonLabel(conversationQuery.data.handoff_reason, locale)}`
              : ""}
          </Text>
        </View>

        <View style={styles.backBtn} />
      </View>

      {/* Floating Compact Order Pill Bar */}

      {linkedOrderId ? (
        <View style={styles.orderStripOuter}>
          <Pressable
            onPress={() =>
              router.push(`/order/${encodeURIComponent(linkedOrderId)}`)
            }

            accessibilityRole="button"

            style={({ pressed }) => [
              styles.orderStripPill,

              isRtl && styles.rowRtl,

              pressed && styles.pressed,
            ]}
          >
            <View style={styles.orderIconCircle}>
              <AppIcon name="package" size={15} color={colors.textOnPrimary} />
            </View>

            <View style={styles.flex}>
              <Text style={[styles.orderStripTitle, isRtl && styles.textRtl]}>
                {t.orderHeader} {formatOrderCode(linkedOrderId)}
                {linkedPreviewOrder
                  ? ` · ${formatPkr(linkedPreviewOrder.total_paisa)}`
                  : ""}
              </Text>
            </View>

            {linkedPreviewOrder ? (
              <StatusPill
                label={
                  linkedPreviewOrder.payment_status === "VERIFIED"
                    ? t.paymentVerified
                    : t.paymentNeedsReview
                }

                tone={paymentStatusTone(linkedPreviewOrder.payment_status)}
              />
            ) : (
              <Text style={styles.viewOrderText}>{t.viewOrder}</Text>
            )}

            <AppIcon
              name={isRtl ? "chevron-left" : "chevron-right"}

              size={15}

              color={colors.textSecondary}
            />
          </Pressable>
        </View>
      ) : null}

      <KeyboardAvoidingView
        style={styles.flex}

        behavior={Platform.OS === "ios" ? "padding" : undefined}

        keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
      >
        <ScrollView
          style={{ maxHeight: 280 }}
          contentContainerStyle={styles.bannerWrap}
          keyboardShouldPersistTaps="handled"
        >
          {conversationQuery.data && (
            <ConversationControl
              key={conversationId}
              conversation={conversationQuery.data}
              refresh={() => {
                void conversationQuery.refetch();
                void messagesQuery.refetch();
              }}
            />
          )}
          {voiceOpen && (
            <VoiceIntake
              key={conversationId}
              conversation={conversationId}
              accepted={() => {
                void conversationQuery.refetch();
                void messagesQuery.refetch();
              }}
            />
          )}
          <ModeAndStatusBanners isPreview={isPreview} isOffline={isOffline} />
          {conversationQuery.data && (
            <ConversationCheckout
              key={`checkout-${conversationId}`}
              customerId={conversationQuery.data.customer_id}
            />
          )}
          <ProductPhotoIntake
            key={`photo-${conversationId}`}
            conversation={conversationId}
            refresh={() => {
              void messagesQuery.refetch();
              void conversationQuery.refetch();
            }}
          />

          {sendError ? (
            <ErrorCard
              message={
                pendingSend
                  ? `${sendError} Retry sends the same message safely.`
                  : sendError
              }
            />
          ) : null}

          {conversationQuery.error ? (
            <ErrorCard
              message="Could not load the latest sales reply."
              onRetry={() => void conversationQuery.refetch()}
            />
          ) : null}

          {!isPreview && (
            <Text style={styles.navSub}>
              <TranslatedText
                text={
                  "Simulate an incoming customer message. Replies stay in this app."
                }
              />
            </Text>
          )}

          {sendMutation.isSuccess && !isPreview && (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/more/jobs")}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Text style={styles.viewOrderText}>
                <TranslatedText
                  text={"Message accepted · view background task"}
                />
              </Text>
            </Pressable>
          )}
        </ScrollView>

        <FlatList
          ListHeaderComponent={
            !conversationQuery.data?.replies?.length &&
            conversationQuery.data?.sales_reply ? (
              <View
                style={[
                  styles.bubble,
                  styles.customerBubble,
                  { marginTop: 12 },
                ]}
              >
                <Text style={[styles.bubbleText, { fontWeight: "700" }]}>
                  <TranslatedText
                    text={"Sales agent · latest simulated reply"}
                  />
                </Text>
                <Text selectable style={styles.bubbleText}>
                  {conversationQuery.data.sales_reply}
                </Text>
              </View>
            ) : undefined
          }
          showsVerticalScrollIndicator={false}

          data={conversationTurns(
            messages,
            conversationQuery.data?.replies ?? [],
          )}

          keyExtractor={(item) => item.id}

          contentContainerStyle={styles.messagesList}

          renderItem={({ item }) => {
            const isSeller =
              item.role === "seller" || item.role === "assistant";
            const confirmMatch = /\bconfirm\s+[a-z0-9_-]{3,40}\b/i.exec(
              item.text,
            )?.[0];

            return (
              <View
                style={[
                  styles.bubbleWrap,
                  isSeller ? styles.bubbleRight : styles.bubbleLeft,
                ]}
              >
                <View
                  style={[
                    styles.bubble,

                    isSeller ? styles.sellerBubble : styles.customerBubble,
                  ]}
                >
                  <Text
                    style={[
                      styles.roleTag,
                      isSeller && styles.sellerRoleTag,
                      isRtl && styles.textRtl,
                    ]}
                  >
                    {item.role === "assistant"
                      ? isRtl
                        ? "سیلز ایجنٹ · نقلی جواب"
                        : "Sales agent · simulated reply"
                      : item.role === "seller"
                        ? isRtl
                          ? "سیلر · نقلی جواب"
                          : "Seller · simulated reply"
                        : isRtl
                          ? "گاہک · نقلی چینل"
                          : "Customer · simulated"}
                  </Text>

                  {item.type === "image" ? (
                    <View style={styles.attachmentTag}>
                      <AppIcon name="receipt" size={14} color={colors.ink} />

                      <Text style={styles.attachmentText}>
                        <TranslatedText text={"Receipt evidence ("} />
                        {item.evidence_id ?? "image"})
                      </Text>
                    </View>
                  ) : null}

                  {/* SEC-24: Render all chat text strictly as plain text, never HTML */}

                  <Text
                    selectable
                    style={[
                      styles.bubbleText,
                      isSeller && styles.sellerBubbleText,
                    ]}
                  >
                    {item.text}
                  </Text>

                  {confirmMatch ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setDraft(confirmMatch)}
                      style={styles.copyConfirmChip}
                    >
                      <Text style={styles.copyConfirmText}>
                        {isRtl
                          ? `کوڈ استعمال کریں: ${confirmMatch}`
                          : `Use confirmation code: ${confirmMatch}`}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            );
          }}
        />

        {/* Pill Composer */}

        <View style={styles.composerOuter}>
          <View style={[styles.composerPill, isRtl && styles.rowRtl]}>
            <Pressable
              onPress={handleVoicePress}

              accessibilityRole="button"

              accessibilityLabel={
                voiceOpen
                  ? "Close voice note controls"
                  : "Record customer voice note"
              }

              style={styles.iconBtn}
            >
              <AppIcon name="mic-off" size={18} color={colors.textMuted} />
            </Pressable>

            {linkedOrderId ? (
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/order/payment-review",

                    params: { orderId: linkedOrderId },
                  })
                }

                accessibilityRole="button"

                accessibilityLabel={t.uploadReceipt}

                style={styles.iconBtn}
              >
                <AppIcon name="receipt" size={18} color={colors.ink} />
              </Pressable>
            ) : null}

            <TextInput
              value={draft}

              onChangeText={setDraft}

              placeholder={t.chatPlaceholder}

              placeholderTextColor={colors.textMuted}

              style={[styles.input, isRtl && styles.textRtl]}

              multiline

              editable={!isOffline && !sendMutation.isPending && !pendingSend}
            />

            <Pressable
              onPress={handleSend}

              disabled={
                isOffline || draft.trim().length === 0 || sendMutation.isPending
              }

              accessibilityRole="button"

              accessibilityLabel={t.send}

              style={({ pressed }) => [
                styles.sendCircle,

                (isOffline || draft.trim().length === 0) && styles.disabled,

                pressed && styles.pressed,
              ]}
            >
              <AppIcon
                name="arrow-up"
                size={18}
                color={colors.textOnPrimary}
                strokeWidth={2.2}
              />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },

  flex: { flex: 1 },

  navBar: {
    flexDirection: "row",

    alignItems: "center",

    justifyContent: "space-between",

    paddingHorizontal: spacing.sm,

    paddingVertical: spacing.xs,

    backgroundColor: colors.bg,
  },

  backBtn: {
    minWidth: touchTarget.minWidth,

    minHeight: touchTarget.minHeight,

    alignItems: "center",

    justifyContent: "center",
  },

  centerHead: {
    flex: 1,

    alignItems: "center",
  },

  navTitle: {
    ...typography.cardTitle,

    fontWeight: "700",

    color: colors.textPrimary,
  },

  navSub: {
    ...typography.micro,

    color: colors.textSecondary,
  },

  rowRtl: { flexDirection: "row-reverse" },

  textRtl: { textAlign: "right" },

  orderStripOuter: {
    paddingHorizontal: spacing.screen,

    paddingBottom: spacing.xs,
  },

  orderStripPill: {
    flexDirection: "row",

    alignItems: "center",

    gap: spacing.xs + 2,

    paddingHorizontal: 12,

    paddingVertical: 8,

    backgroundColor: colors.tray,

    borderRadius: radius.pill,

    minHeight: 48,
  },

  orderIconCircle: {
    width: 32,

    height: 32,

    borderRadius: 16,

    backgroundColor: colors.ink,

    alignItems: "center",

    justifyContent: "center",
  },

  orderStripTitle: {
    ...typography.bodyMedium,

    fontWeight: "600",

    color: colors.textPrimary,
  },

  viewOrderText: {
    ...typography.caption,

    color: colors.ink,

    fontWeight: "700",
  },

  bannerWrap: {
    paddingHorizontal: spacing.screen,

    paddingTop: spacing.xxs,
  },

  messagesList: {
    padding: spacing.screen,

    gap: spacing.sm,
  },

  bubbleWrap: {
    flexDirection: "row",
  },

  bubbleLeft: {
    justifyContent: "flex-start",
  },

  bubbleRight: {
    justifyContent: "flex-end",
  },

  bubble: {
    maxWidth: "82%",

    borderRadius: radius.lg,

    paddingHorizontal: spacing.md,

    paddingVertical: spacing.sm + 2,

    gap: 6,
  },

  customerBubble: {
    backgroundColor: colors.tray,
  },

  sellerBubble: {
    backgroundColor: colors.ink,
  },

  bubbleText: {
    ...typography.body,

    color: colors.textPrimary,
  },

  sellerBubbleText: {
    color: colors.textOnPrimary,
  },

  roleTag: {
    ...typography.micro,
    color: colors.textSecondary,
    fontWeight: "700",
  },

  sellerRoleTag: {
    color: colors.textOnDarkMuted,
  },

  copyConfirmChip: {
    minHeight: touchTarget.minHeight,
    marginTop: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignSelf: "flex-start",
    justifyContent: "center",
  },

  copyConfirmText: {
    ...typography.micro,
    color: colors.ink,
    fontWeight: "700",
  },

  attachmentTag: {
    flexDirection: "row",

    alignItems: "center",

    gap: 5,

    paddingHorizontal: 10,

    paddingVertical: 5,

    borderRadius: radius.pill,

    backgroundColor: colors.surface,

    alignSelf: "flex-start",
  },

  attachmentText: {
    ...typography.caption,

    color: colors.ink,

    fontWeight: "600",
  },

  composerOuter: {
    paddingHorizontal: spacing.screen,

    paddingVertical: spacing.xs + 2,

    backgroundColor: colors.bg,
  },

  composerPill: {
    flexDirection: "row",

    alignItems: "flex-end",

    gap: 6,

    backgroundColor: colors.tray,

    borderRadius: 26,

    paddingHorizontal: 6,

    paddingVertical: 5,
  },

  iconBtn: {
    minWidth: touchTarget.minWidth,
    minHeight: touchTarget.minHeight,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },

  input: {
    flex: 1,
    minHeight: touchTarget.minHeight,
    maxHeight: 110,
    paddingHorizontal: spacing.xs,
    paddingVertical: 10,
    color: colors.textPrimary,
    ...typography.body,
  },

  sendCircle: {
    minWidth: touchTarget.minWidth,
    minHeight: touchTarget.minHeight,
    borderRadius: 22,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },

  disabled: { opacity: 0.4 },

  pressed: { opacity: 0.78 },
});
