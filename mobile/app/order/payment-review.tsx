import { TranslatedText } from "../../src/components/TranslatedText";
import {
  formatPaymentStatusShort,
  formatOrderCode,
} from "../../src/utils/displayLabels";

import { OwnerClaimReview } from "../../src/components/OwnerClaimReview";
import { ReceiptIntake } from "../../src/components/ReceiptIntake";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiError } from "../../src/api/client";
import { AppIcon } from "../../src/components/AppIcon";
import {
  ErrorCard,
  ModeAndStatusBanners,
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
import { formatCodeLtr, formatPkr } from "../../src/utils/money";

export default function PaymentReviewScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ orderId?: string }>();
  const orderId = typeof params.orderId === "string" ? params.orderId : "";

  const { t, isRtl, copy } = useI18n();
  const { mode, sellerId, isOffline, apiClient } = useSession();
  const preview = usePreviewStore();
  const queryClient = useQueryClient();

  const [overrideReason, setOverrideReason] = useState("");
  const [newRefInput, setNewRefInput] = useState("");
  const [newSenderLast4, setNewSenderLast4] = useState("");
  const [showTechnical, setShowTechnical] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isPreview = mode === "preview";

  const orderQuery = useQuery({
    queryKey: ["seller", sellerId, "order", orderId],
    queryFn: () => apiClient.getOrder(orderId),
    enabled: !isPreview && !isOffline && orderId.length > 0,
  });

  const graphQuery = useQuery({
    queryKey: ["seller", sellerId, "graph", orderId],
    queryFn: () => apiClient.getGraph({ orderId }),
    enabled: !isPreview && !isOffline && orderId.length > 0,
  });

  const claimIds = [
    ...new Set(
      (graphQuery.data?.nodes ?? [])
        .filter(
          (node) =>
            node.kind === "claim" &&
            node.data.evidence_version === orderQuery.data?.evidence_version,
        )
        .map((node) => node.ref_id),
    ),
  ].sort();
  const claimsQuery = useQuery({
    queryKey: [
      "seller",
      sellerId,
      "claims",
      orderId,
      orderQuery.data?.evidence_version,
      claimIds.join(","),
    ],
    queryFn: async () => ({
      items: await Promise.all(claimIds.map((id) => apiClient.getClaim(id))),
    }),
    enabled:
      !isPreview && !isOffline && Boolean(orderQuery.data && graphQuery.data),
  });

  const order = useMemo(
    () =>
      isPreview
        ? (preview.orders.find((o) => o.id === orderId) ?? null)
        : (orderQuery.data ?? null),
    [isPreview, preview.orders, orderId, orderQuery.data],
  );

  const claim = useMemo(() => {
    if (isPreview) {
      return preview.claimsByOrder[orderId] ?? null;
    }
    return (
      claimsQuery.data?.items
        .filter(
          (c) =>
            c.order_id === orderId &&
            c.evidence_version === order?.evidence_version,
        )
        .sort((a, b) => b.evidence_version - a.evidence_version)[0] ?? null
    );
  }, [
    isPreview,
    orderId,
    preview.claimsByOrder,
    claimsQuery.data?.items,
    order?.evidence_version,
  ]);

  const findingsQuery = useQuery({
    queryKey: ["seller", sellerId, "findings", claim?.id],
    queryFn: () => apiClient.getClaimFindings(claim!.id),
    enabled: !isPreview && !isOffline && Boolean(claim?.id),
  });

  const evidenceImageQuery = useQuery({
    queryKey: ["seller", sellerId, "evidence-content", claim?.evidence_id],
    queryFn: () => apiClient.fetchAuthorizedEvidenceDataUri(claim!.evidence_id),
    enabled: !isPreview && !isOffline && Boolean(claim?.evidence_id),
  });

  const graph = isPreview
    ? (preview.graphsByOrder[orderId] ?? null)
    : (graphQuery.data ?? null);
  const findings = isPreview
    ? claim
      ? (preview.findingsByClaim[claim.id] ?? [])
      : []
    : (findingsQuery.data ?? []);

  const submitClaimMutation = useMutation({
    mutationFn: async () => {
      if (!order) throw new Error("Order not loaded");
      if (!newRefInput.trim())
        throw new Error("Enter a payment reference first.");
      if (isPreview) {
        return preview.attachReceiptPreview({
          orderId: order.id,
          reference: newRefInput.trim(),
          amountPaisa: order.total_paisa,
          senderLast4: newSenderLast4.trim(),
        });
      }
      // Minimal valid 1x1 PNG for claim binding if no gallery picker used in web mode
      throw new Error("Use receipt image upload in API mode.");
    },
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback(
        "Receipt claim recorded and held (INV-2: screenshot alone never verifies payment). Confirm a matching merchant record next.",
      );
      if (!isPreview) {
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "claims"],
        });
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "order", orderId],
        });
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "graph", orderId],
        });
      }
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Claim failed.",
      );
    },
  });

  const reinvestigateMutation = useMutation({
    mutationFn: async () => {
      if (!claim) throw new Error("No claim found for this order.");
      if (isPreview) {
        const matched = preview.reinvestigateOrderPreview(orderId);
        return {
          run_id: "preview-reinvestigate",
          matched,
        };
      }
      const latest = await apiClient.getClaim(claim.id);
      if (
        latest.order_id !== orderId ||
        latest.evidence_version !== order?.evidence_version ||
        latest.version == null
      )
        throw new Error(
          "Evidence changed. Refresh this order before rechecking.",
        );
      const res = await apiClient.reinvestigateClaim(latest.id, latest.version);
      return { run_id: res.run_id, matched: false };
    },
    onSuccess: async (res) => {
      setErrorMsg(null);
      if (isPreview) {
        setFeedback(
          res.matched
            ? "Matched confirmed merchant record! Payment is now VERIFIED and ready for human dispatch approval."
            : "Still UNVERIFIED: confirm a matching merchant bank/SMS record in Records first.",
        );
      } else {
        setFeedback(`Re-investigation queued (run ${res.run_id}).`);
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "order", orderId],
        });
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "graph", orderId],
        });
      }
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Re-investigation failed.",
      );
    },
  });

  const overrideMutation = useMutation({
    mutationFn: async () => {
      const reason = overrideReason.trim();
      if (reason.length < 5) {
        throw new Error(
          "Please provide a clear reason (at least 5 characters).",
        );
      }
      if (isPreview) {
        return { run_id: "preview-override-run" };
      }
      const expectedVersion = orderQuery.data?.version ?? 1;
      return apiClient.overridePayment(orderId, {
        expected_version: expectedVersion,
        reason,
      });
    },
    onSuccess: async (res) => {
      setErrorMsg(null);
      setOverrideReason("");
      setFeedback(
        `Reconsideration submitted (run ${res.run_id}). Server verification remains authoritative.`,
      );
      if (!isPreview) {
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "order", orderId],
        });
      }
    },
    onError: (err) => {
      if (err instanceof ApiError && err.isForbidden) {
        setErrorMsg(t.forbiddenBody);
      } else if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else if (err instanceof Error) {
        setErrorMsg(err.message);
      }
    },
  });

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
        <Text style={styles.navTitle} numberOfLines={1}>
          {t.paymentReviewTitle} · {formatOrderCode(orderId)}
        </Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <ModeAndStatusBanners isOffline={isOffline} />

        {feedback ? (
          <View style={styles.feedbackBox} accessibilityRole="text">
            <AppIcon name="check-circle" size={16} color={colors.emerald} />
            <Text style={styles.feedbackText}>{feedback}</Text>
          </View>
        ) : null}

        {errorMsg ? <ErrorCard message={errorMsg} /> : null}

        {order &&
        claim &&
        !isPreview &&
        claim.advisory_hold &&
        !claim.reviewed_from &&
        claim.sender_source === "model" &&
        order.status === "HELD" ? (
          <OwnerClaimReview key={claim.id} order={order} claim={claim} />
        ) : null}
        {order &&
        !isPreview &&
        order.payment_mode === "PREPAID" &&
        !["DISPATCHED", "DELIVERED", "CANCELLED", "EXPIRED"].includes(
          order.status,
        ) ? (
          <ReceiptIntake key={`${order.id}:${order.version}`} order={order} />
        ) : null}
        {evidenceImageQuery.error ? (
          <ErrorCard
            message="Receipt could not be loaded. Refresh to retry."
            onRetry={() => void evidenceImageQuery.refetch()}
          />
        ) : null}
        {claimsQuery.error || orderQuery.error ? (
          <ErrorCard
            message="Payment data could not be loaded. Refresh before taking action."
            onRetry={() => {
              void orderQuery.refetch();
              void claimsQuery.refetch();
            }}
          />
        ) : null}
        {/* Dark Claim Hero Card OR Attach Claim Form */}
        {claim ? (
          <View style={styles.darkClaimCard}>
            <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
              <View>
                <Text style={styles.darkCaption}>
                  <TranslatedText text={"Claimed Amount"} />
                </Text>
                <Text style={styles.darkAmount}>
                  {formatPkr(claim.amount_paisa)}
                </Text>
              </View>
              <StatusPill
                label={formatPaymentStatusShort(claim.status ?? "UNVERIFIED")}
                tone={
                  claim.status === "VERIFIED"
                    ? "emerald"
                    : claim.status === "CONFLICT"
                      ? "red"
                      : "amber"
                }
              />
            </View>
            <Text style={styles.darkMeta}>
              <TranslatedText text={"Sender last 4:"} />{" "}
              {claim.sender_last4
                ? `****${claim.sender_last4}`
                : "Not provided"}{" "}
              <TranslatedText text={"· Evidence v"} />
              {claim.evidence_version}
              {claim.sender_confidence_bps != null
                ? ` · Confidence ${Math.round(claim.sender_confidence_bps / 100)}% (${claim.sender_confidence_bps} bps)`
                : ""}
            </Text>
            <Text style={styles.darkMeta}>
              <TranslatedText text={"Ref digest:"} trailing />
              {formatCodeLtr(claim.reference_digest)}
            </Text>
            {claim.reviewed_from ? (
              <Text style={styles.darkMeta}>
                <TranslatedText text={"Reviewed from claim"} trailing />
                {formatCodeLtr(claim.reviewed_from)}
                {claim.reviewed_by ? ` · by ${claim.reviewed_by}` : ""}
              </Text>
            ) : null}

            {isPreview ? (
              <View style={styles.previewReceiptBox}>
                <AppIcon name="receipt" size={22} color={colors.ink} />
                <View style={styles.flex}>
                  <Text style={styles.previewReceiptTitle}>
                    <TranslatedText text={"Synthetic Receipt Evidence"} />
                  </Text>
                  <Text style={styles.meta}>
                    {claim.evidence_id}{" "}
                    <TranslatedText
                      text={"· Protected private storage in API mode"}
                      leading
                    />
                  </Text>
                </View>
              </View>
            ) : evidenceImageQuery.isLoading ? (
              <ActivityIndicator
                color={colors.textOnPrimary}
                style={{ marginVertical: 12 }}
              />
            ) : evidenceImageQuery.data ? (
              <Image
                source={{ uri: evidenceImageQuery.data }}
                style={styles.receiptImage}
                resizeMode="contain"
                accessibilityLabel={copy("Uploaded payment receipt")}
              />
            ) : null}
          </View>
        ) : order && isPreview ? (
          <View style={[styles.outerTray, glassCardSubtle]}>
            <Text style={styles.trayTitle}>
              <TranslatedText text={"Log Customer Receipt Claim"} />
            </Text>
            <View style={styles.innerCard}>
              <Text style={styles.meta}>
                <TranslatedText text={"Log a customer transfer claim ("} />
                {formatPkr(order.total_paisa)}
                <TranslatedText
                  text={
                    "). Under INV-2, uploading a claim holds the order until matched against confirmed merchant records."
                  }
                />
              </Text>
              <TextInput
                value={newRefInput}
                onChangeText={setNewRefInput}
                placeholder={copy("Transaction reference (e.g. TXN-9921)")}
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
              <TextInput
                value={newSenderLast4}
                onChangeText={setNewSenderLast4}
                placeholder={copy("Sender account last 4 digits (optional)")}
                placeholderTextColor={colors.textMuted}
                maxLength={4}
                keyboardType="number-pad"
                style={styles.input}
              />
              <Pressable
                onPress={() => submitClaimMutation.mutate()}
                disabled={isOffline || submitClaimMutation.isPending}
                accessibilityRole="button"
                style={({ hovered, pressed }) => [
                  styles.blackPillBtn,
                  hovered && buttonHoverLift,
                  pressed && styles.pressed,
                ]}
              >
                <AppIcon name="upload" size={16} color={colors.textOnPrimary} />
                <Text style={styles.blackPillText}>
                  <TranslatedText text={"Upload Receipt & Hold for Match"} />
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* Primary Actions */}
        <View style={styles.ctaRow}>
          <Pressable
            onPress={() => reinvestigateMutation.mutate()}
            disabled={isOffline || !claim || reinvestigateMutation.isPending}
            accessibilityRole="button"
            style={({ hovered, pressed }) => [
              styles.blackPillBtn,
              (isOffline || !claim) && styles.disabled,
              hovered && Boolean(claim) && buttonHoverLift,
              pressed && styles.pressed,
            ]}
          >
            <AppIcon name="refresh" size={17} color={colors.textOnPrimary} />
            <Text style={styles.blackPillText}>{t.reinvestigateClaim}</Text>
          </Pressable>
          {!claim ? (
            <Text style={[styles.meta, isRtl && styles.textRtl]}>
              {isRtl
                ? "دوبارہ جانچ سے پہلے رسید اپ لوڈ اور جمع کروائیں۔"
                : "Upload and extract a payment receipt claim first before re-investigating."}
            </Text>
          ) : isOffline ? (
            <Text style={[styles.meta, isRtl && styles.textRtl]}>
              {t.offlineBanner}
            </Text>
          ) : null}

          <View style={styles.dualLinks}>
            <Pressable
              onPress={() => router.push("/more/records")}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.grayPillBtn,
                styles.flex,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.grayPillText}>{t.reviewMerchantRecords}</Text>
            </Pressable>

            <Pressable
              onPress={() => router.push("/more/drafts")}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.grayPillBtn,
                styles.flex,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.grayPillText}>
                <TranslatedText text={"Clarification Drafts"} />
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Nested Tray: Deterministic Findings */}
        <View style={[styles.outerTray, glassCardSubtle]}>
          <Text style={[styles.trayTitle, isRtl && styles.textRtl]}>
            {t.evidenceFindingsTitle}
          </Text>
          {findings.length === 0 ? (
            <View style={styles.innerCard}>
              <Text style={styles.meta}>{t.noFindingsYet}</Text>
            </View>
          ) : (
            <View style={styles.innerCard}>
              {findings.map((f, idx) => (
                <View
                  key={`${f.rule ?? f.code ?? idx}`}
                  style={[
                    styles.findingRow,
                    idx < findings.length - 1 && styles.rowBorder,
                  ]}
                >
                  <Text style={styles.findingRule}>
                    {String(f.rule ?? f.code ?? "FINDING")}
                  </Text>
                  <Text style={styles.findingMsg}>
                    {String(
                      f.message ??
                        (Array.isArray(f.explanations)
                          ? f.explanations.join(" ")
                          : "Open Activity for the recorded finding."),
                    )}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>

        {graph && graph.explanations.length > 0 ? (
          <View style={[styles.outerTray, glassCardSubtle]}>
            <Text style={[styles.trayTitle, isRtl && styles.textRtl]}>
              {isRtl ? "تفتیش کی وضاحت" : "Investigation explanations"}
            </Text>
            <View style={styles.innerCard}>
              {graph.explanations.map((exp, idx) => (
                <Text
                  key={idx}
                  style={[styles.explanation, isRtl && styles.textRtl]}
                >
                  {exp}
                </Text>
              ))}
            </View>
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showTechnical }}
          onPress={() => setShowTechnical((value) => !value)}
          style={{ minHeight: 48, justifyContent: "center" }}
        >
          <Text style={styles.trayTitle}>
            {showTechnical
              ? isRtl
                ? "تکنیکی تفصیل چھپائیں (گراف آئی ڈیز اور روابط)"
                : "Hide technical details (graph IDs & relationships)"
              : isRtl
                ? "تکنیکی تفصیل دیکھیں (گراف آئی ڈیز اور روابط)"
                : "Show technical details (graph IDs & relationships)"}
          </Text>
        </Pressable>
        {/* Nested Tray: Accessible Evidence Relationships */}
        {showTechnical && (
          <View style={[styles.outerTray, glassCardSubtle]}>
            <Text style={[styles.trayTitle, isRtl && styles.textRtl]}>
              {t.relationshipListTitle}
            </Text>
            {graph ? (
              <View style={styles.innerCard}>
                {graph.explanations.map((exp, idx) => (
                  <Text key={idx} style={styles.explanation}>
                    {exp}
                  </Text>
                ))}
                {graph.nodes.map((node) => (
                  <View key={node.id} style={styles.nodeRow}>
                    <StatusPill
                      label={node.kind}
                      tone="neutral"
                      icon="git-branch"
                    />
                    <View style={styles.flex}>
                      <Text style={styles.nodeLabel}>{node.label}</Text>
                      <Text style={styles.meta}>
                        {node.source} · {formatCodeLtr(node.ref_id)}
                      </Text>
                    </View>
                  </View>
                ))}
                {graph.edges.map((edge) => (
                  <View key={edge.id} style={styles.edgeRow}>
                    <AppIcon
                      name="arrow-right"
                      size={13}
                      color={colors.textSecondary}
                    />
                    <Text style={styles.edgeLine}>
                      {edge.kind} ({edge.basis})
                    </Text>
                  </View>
                ))}
              </View>
            ) : (
              <View style={styles.innerCard}>
                <Text style={styles.meta}>
                  <TranslatedText
                    text={"No evidence relationships recorded yet."}
                  />
                </Text>
              </View>
            )}
          </View>
        )}
        {/* Owner-only Reconsideration */}
        <View style={[styles.outerTray, glassCardSubtle]}>
          <Text style={[styles.trayTitle, isRtl && styles.textRtl]}>
            {t.ownerOverrideTitle}
          </Text>
          <View style={styles.innerCard}>
            <Text style={[styles.meta, isRtl && styles.textRtl]}>
              {t.ownerOverrideHint}
            </Text>
            <TextInput
              value={overrideReason}
              onChangeText={setOverrideReason}
              placeholder={t.overrideReasonPlaceholder}
              placeholderTextColor={colors.textMuted}
              multiline
              style={[styles.reasonInput, isRtl && styles.textRtl]}
            />
            <Pressable
              onPress={() => overrideMutation.mutate()}
              disabled={
                isOffline ||
                overrideMutation.isPending ||
                overrideReason.trim().length < 5
              }
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.blackPillBtn,
                (isOffline || overrideReason.trim().length < 5) &&
                  styles.disabled,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.blackPillText}>{t.submitOverride}</Text>
            </Pressable>
            {overrideReason.trim().length < 5 ? (
              <Text style={[styles.meta, isRtl && styles.textRtl]}>
                {isRtl
                  ? "نظرثانی فعال کرنے کے لیے کم از کم 5 حروف کی وجہ درج کریں۔"
                  : "Enter at least 5 characters explaining the reason to enable submission."}
              </Text>
            ) : null}
          </View>
        </View>
      </ScrollView>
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
  navTitle: {
    ...typography.sectionTitle,
    color: colors.textPrimary,
    flex: 1,
    textAlign: "center",
  },
  content: {
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xl,
    gap: 14,
  },
  rowRtl: { flexDirection: "row-reverse" },
  textRtl: { textAlign: "right" },
  rowBetween: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.xs,
  },
  feedbackBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.emeraldBg,
    borderColor: colors.emeraldBorder,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  feedbackText: { ...typography.caption, color: colors.emerald, flex: 1 },
  darkClaimCard: {
    backgroundColor: colors.ink,
    borderRadius: radius.xl,
    padding: spacing.screen,
    gap: spacing.xs + 2,
  },
  darkCaption: {
    ...typography.caption,
    color: colors.textOnDarkMuted,
  },
  darkAmount: {
    ...typography.balanceHero,
    color: colors.textOnPrimary,
    marginTop: 2,
  },
  darkMeta: {
    ...typography.caption,
    color: colors.textOnDarkMuted,
  },
  previewReceiptBox: {
    marginTop: spacing.xs,
    borderRadius: radius.md,
    backgroundColor: colors.inkChip,
    padding: spacing.sm + 2,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  previewReceiptTitle: {
    ...typography.bodyMedium,
    fontWeight: "700",
    color: colors.ink,
  },
  receiptImage: {
    width: "100%",
    height: 220,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    marginTop: spacing.xs,
  },
  ctaRow: {
    gap: 8,
  },
  dualLinks: {
    flexDirection: "row",
    gap: 8,
  },
  blackPillBtn: {
    minHeight: 50,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  blackPillText: {
    ...typography.bodyMedium,
    color: colors.textOnPrimary,
    fontWeight: "700",
  },
  grayPillBtn: {
    minHeight: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.tray,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  grayPillText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: "600",
  },
  outerTray: {
    borderRadius: radius.xl - 4,
    padding: 12,
    gap: 8,
  },
  trayTitle: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: "600",
    paddingHorizontal: 4,
  },
  innerCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg - 4,
    padding: spacing.md,
    gap: spacing.sm,
  },
  input: {
    minHeight: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.tray,
    paddingHorizontal: spacing.md,
    color: colors.textPrimary,
    ...typography.body,
  },
  meta: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  findingRow: {
    gap: 2,
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: spacing.xs,
  },
  findingRule: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: "700",
  },
  findingMsg: {
    ...typography.body,
    color: colors.textSecondary,
  },
  explanation: {
    ...typography.body,
    color: colors.textPrimary,
  },
  nodeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  nodeLabel: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
    fontWeight: "600",
  },
  edgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  edgeLine: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: "600",
  },
  reasonInput: {
    minHeight: 74,
    borderRadius: radius.md,
    backgroundColor: colors.tray,
    padding: spacing.sm,
    color: colors.textPrimary,
    ...typography.body,
    textAlignVertical: "top",
  },
  disabled: { opacity: 0.48 },
  pressed: { opacity: 0.8 },
});
