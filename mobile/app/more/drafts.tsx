import { TranslatedText } from "../../src/components/TranslatedText";
import { formatOrderCode } from "../../src/utils/displayLabels";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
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
import { buttonHoverLift, glassCardSubtle } from "../../src/theme/glass";
import {
  colors,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../../src/theme/tokens";
export default function ClarificationDraftsScreen() {
  const router = useRouter();
  const { isRtl, copy } = useI18n();
  const { mode, sellerId, isOffline, apiClient } = useSession();
  const preview = usePreviewStore();
  const queryClient = useQueryClient();
  const isPreview = mode === "preview";

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const draftsQuery = useQuery({
    queryKey: ["seller", sellerId, "drafts"],
    queryFn: () => apiClient.listDrafts(),
    enabled: !isPreview && !isOffline,
  });

  const approveMutation = useMutation({
    mutationFn: async (params: { id: string; version: number }) => {
      if (isPreview) {
        preview.approveDraftPreview(params.id);
        return null;
      }
      return apiClient.approveDraft(params.id, params.version);
    },
    onSuccess: async () => {
      setErrMsg(null);
      setFeedback(
        "Draft approved by human and queued on simulated customer channel.",
      );
      if (!isPreview) {
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "drafts"],
        });
      }
    },
    onError: (err) => {
      setErrMsg(
        err instanceof ApiError ? err.message : "Could not approve draft.",
      );
    },
  });

  const drafts = isPreview ? preview.drafts : (draftsQuery.data ?? []);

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
        <Text style={styles.navTitle}>
          <TranslatedText text={"Clarification Drafts"} />
        </Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={!isPreview && draftsQuery.isRefetching}
            onRefresh={() => void draftsQuery.refetch()}
            tintColor={colors.ink}
          />
        }
      >
        <ModeAndStatusBanners isOffline={isOffline} />

        <View style={styles.heroCard}>
          <Text style={styles.heroCaption}>
            <TranslatedText text={"Human-in-the-Loop Customer Replies"} />
          </Text>
          <Text style={styles.heroTitle}>
            <TranslatedText text={"Polite Payment Follow-Ups"} />
          </Text>
          <Text style={styles.heroSub}>
            <TranslatedText
              text={
                "SEC-46: Held orders are never accusations. Outgoing clarification drafts require explicit human approval and send over the labeled simulated channel."
              }
            />
          </Text>
        </View>

        {feedback ? (
          <View style={styles.feedbackBox}>
            <AppIcon name="check-circle" size={16} color={colors.emerald} />
            <Text style={styles.feedbackText}>{feedback}</Text>
          </View>
        ) : null}

        {errMsg ? <ErrorCard message={errMsg} /> : null}

        {!isPreview && draftsQuery.isLoading ? (
          <SkeletonBlock height={120} />
        ) : drafts.length === 0 ? (
          <EmptyCard icon="mail" message="No pending clarification drafts." />
        ) : (
          drafts.map((draft) => {
            const isSent =
              draft.status === "sent" ||
              draft.status === "sent_simulated" ||
              draft.status === "approved";
            return (
              <View key={draft.id} style={[styles.outerTray, glassCardSubtle]}>
                <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
                  <Pressable
                    onPress={() =>
                      router.push(
                        `/order/${encodeURIComponent(draft.order_id)}`,
                      )
                    }
                    accessibilityRole="button"
                    style={{ flex: 1 }}
                  >
                    <Text style={styles.orderLink} numberOfLines={1}>
                      <TranslatedText text={"Order"} trailing />
                      {formatOrderCode(draft.order_id)} · {draft.language}
                    </Text>
                  </Pressable>
                  <StatusPill
                    label={isSent ? "Sent (Simulated)" : "Needs approval"}
                    tone={isSent ? "emerald" : "amber"}
                  />
                </View>

                <View style={styles.innerBubble}>
                  <Text style={styles.draftText}>{draft.text}</Text>
                </View>

                {!isSent ? (
                  <Pressable
                    onPress={() =>
                      approveMutation.mutate({
                        id: draft.id,
                        version: draft.version ?? 1,
                      })
                    }
                    disabled={isOffline || approveMutation.isPending}
                    accessibilityRole="button"
                    style={({ hovered, pressed }) => [
                      styles.approveBtn,
                      isOffline && styles.disabled,
                      hovered && buttonHoverLift,
                      pressed && styles.pressed,
                    ]}
                  >
                    <AppIcon
                      name="send"
                      size={15}
                      color={colors.textOnPrimary}
                    />
                    <Text style={styles.approveBtnText}>
                      <TranslatedText
                        text={"Approve & Send (Simulated Channel)"}
                      />
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  rowRtl: { flexDirection: "row-reverse" },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  backBtn: {
    minWidth: touchTarget.minWidth,
    minHeight: touchTarget.minHeight,
    alignItems: "center",
    justifyContent: "center",
  },
  navTitle: { ...typography.screenTitle, color: colors.textPrimary },
  content: {
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.xl,
    gap: 12,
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
  feedbackBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.emeraldBg,
    borderColor: colors.emeraldBorder,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.sm + 2,
  },
  feedbackText: { ...typography.caption, color: colors.emerald, flex: 1 },
  outerTray: { borderRadius: radius.xl - 4, padding: 12, gap: 10 },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.xs,
    paddingHorizontal: 4,
  },
  orderLink: { ...typography.caption, fontWeight: "700", color: colors.ink },
  innerBubble: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg - 4,
    padding: spacing.md,
  },
  draftText: { ...typography.body, color: colors.textPrimary, lineHeight: 21 },
  approveBtn: {
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  approveBtnText: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.textOnPrimary,
  },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.8 },
});
