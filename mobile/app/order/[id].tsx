import { TranslatedText } from "../../src/components/TranslatedText";
import {
  formatOrderCode,
  formatOrderStatusLabel,
  formatPaymentModeLabel,
} from "../../src/utils/displayLabels";
import { useDisplayNames } from "../../src/state/useDisplayNames";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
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
import { ApprovalSheet } from "../../src/components/ApprovalSheet";
import { OrderTrustStepper } from "../../src/components/OrderTrustStepper";
import {
  EmptyCard,
  ErrorCard,
  ModeAndStatusBanners,
  SkeletonBlock,
} from "../../src/components/StateViews";
import { StatusPill } from "../../src/components/StatusPill";
import {
  evaluateDispatchGuard,
  paymentStatusTone,
} from "../../src/domain/guards";
import { useI18n } from "../../src/i18n/context";
import { usePreviewStore } from "../../src/preview/PreviewDataStore";
import { useSession } from "../../src/state/sessionContext";
import {
  colors,
  getAvatarPalette,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../../src/theme/tokens";
import { formatPkr } from "../../src/utils/money";
import { EvidenceMap } from "../../src/components/EvidenceMap";
import { PackingSlip } from "../../src/components/PackingSlip";
import { OrderConversationLink } from "../../src/components/OrderConversationLink";
import { ReceiptObservations } from "../../src/components/ReceiptObservations";

export default function OrderDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const orderId = typeof params.id === "string" ? params.id : "";

  const { t, isRtl, copy } = useI18n();
  const { mode, sellerId, isOffline, apiClient, markUpdatedNow } = useSession();
  const preview = usePreviewStore();
  const directory = useDisplayNames();
  const queryClient = useQueryClient();

  const [sheetKind, setSheetKind] = useState<
    "approve_dispatch" | "dispatch" | null
  >(null);
  const [showGraphMap, setShowGraphMap] = useState(false);
  const [conflictBanner, setConflictBanner] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const isPreview = mode === "preview";

  const orderQuery = useQuery({
    queryKey: ["seller", sellerId, "order", orderId],
    queryFn: async () => {
      const res = await apiClient.getOrder(orderId);
      markUpdatedNow();
      return res;
    },
    enabled: !isPreview && !isOffline && orderId.length > 0,
  });

  const graphQuery = useQuery({
    queryKey: ["seller", sellerId, "graph", orderId],
    queryFn: () => apiClient.getGraph({ orderId }),
    enabled: !isPreview && !isOffline && orderId.length > 0,
  });

  const shipmentQuery = useQuery({
    queryKey: ["seller", sellerId, "shipment", orderId],
    queryFn: () => apiClient.getOrderShipment(orderId),
    enabled:
      !isPreview &&
      !isOffline &&
      orderId.length > 0 &&
      (orderQuery.data?.status === "DISPATCHED" ||
        orderQuery.data?.status === "DELIVERED"),
  });

  const order = useMemo(() => {
    if (isPreview) {
      return preview.orders.find((o) => o.id === orderId) ?? null;
    }
    return orderQuery.data ?? null;
  }, [isPreview, preview.orders, orderId, orderQuery.data]);

  const handleMutationError = async (err: unknown) => {
    if (err instanceof ApiError && err.isConflict) {
      setConflictBanner(t.conflictRefreshBanner);
      setActionError(null);
      setSheetKind(null);
      await queryClient.invalidateQueries({
        queryKey: ["seller", sellerId, "order", orderId],
      });
      await queryClient.invalidateQueries({
        queryKey: ["seller", sellerId, "orders"],
      });
      return;
    }
    if (err instanceof ApiError) {
      setActionError(
        err.requestId
          ? `${err.message} (${t.requestIdLabel}: ${err.requestId})`
          : err.message,
      );
      return;
    }
    setActionError(err instanceof Error ? err.message : "Action failed.");
  };

  const approveMutation = useMutation({
    mutationFn: async () => {
      if (!order) throw new Error("Order not loaded");
      if (isPreview) {
        preview.approveDispatchPreview(order.id);
        return null;
      }
      return apiClient.approveDispatch(order.id, order.version);
    },
    onSuccess: async () => {
      setSheetKind(null);
      setActionError(null);
      setConflictBanner(null);
      if (!isPreview) {
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "order", orderId],
        });
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "orders"],
        });
      }
    },
    onError: (err) => {
      void handleMutationError(err);
    },
  });

  const dispatchMutation = useMutation({
    mutationFn: async () => {
      if (!order) throw new Error("Order not loaded");
      if (isPreview) {
        preview.dispatchOrderPreview(order.id);
        return null;
      }
      return apiClient.dispatchOrder(order.id, order.version);
    },
    onSuccess: async () => {
      setSheetKind(null);
      setActionError(null);
      setConflictBanner(null);
      if (!isPreview) {
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "order", orderId],
        });
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "orders"],
        });
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "shipment", orderId],
        });
      }
    },
    onError: (err) => {
      void handleMutationError(err);
    },
  });

  const deliverMutation = useMutation({
    mutationFn: async () => {
      if (!order) throw new Error("Order not loaded");
      if (isPreview) {
        preview.deliverOrderPreview(order.id);
        return null;
      }
      return apiClient.deliverOrder(order.id, order.version);
    },
    onSuccess: async () => {
      setActionError(null);
      setConflictBanner(null);
      if (!isPreview) {
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "order", orderId],
        });
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "orders"],
        });
      }
    },
    onError: (err) => {
      void handleMutationError(err);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      if (!order) throw new Error("Order not loaded");
      if (isPreview) {
        preview.cancelOrderPreview(order.id);
        return null;
      }
      return apiClient.cancelOrder(order.id, order.version);
    },
    onSuccess: async () => {
      setActionError(null);
      if (!isPreview) {
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "order", orderId],
        });
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "orders"],
        });
      }
    },
    onError: (err) => {
      void handleMutationError(err);
    },
  });

  const guard = order ? evaluateDispatchGuard(order, { isOffline }) : null;
  const previewClaim =
    isPreview && order ? (preview.claimsByOrder[order.id] ?? null) : null;
  const hasReceipt = isPreview
    ? Boolean(previewClaim?.evidence_id)
    : Boolean(graphQuery.data?.nodes.some((n) => n.kind === "receipt"));

  const linkedPreviewConv = useMemo(
    () =>
      isPreview && order
        ? (preview.conversations.find((c) => c.linkedOrderId === order.id) ??
          null)
        : null,
    [isPreview, order, preview.conversations],
  );

  const customerName = order
    ? isPreview
      ? (directory.customerNames[order.customer_id] ?? order.customer_id)
      : (directory.customerNames[order.customer_id] ??
        `Customer ${order.customer_id.slice(0, 8)}`)
    : "";
  const initials = customerName
    .split(" ")
    .map((p) => p[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const avatarTone = getAvatarPalette(customerName || orderId);

  const paymentLabel = (() => {
    if (!order) return "";
    switch (order.payment_status) {
      case "VERIFIED":
        return t.paymentVerified;
      case "CONFLICT":
        return t.paymentConflict;
      case "NOT_REQUIRED":
        return t.paymentNotRequired;
      case "REJECTED":
        return t.paymentRejected;
      case "AWAITING":
        return t.paymentAwaiting;
      default:
        return t.paymentNeedsReview;
    }
  })();

  const timelineEvents = useMemo(() => {
    if (!order) return [];
    return [
      {
        time: order.confirmed_at ? order.confirmed_at.slice(11, 16) : "Step 1",
        state: "done" as const,
        text: `Order #${order.id} confirmed (${formatPaymentModeLabel(order.payment_mode)}) for ${formatPkr(order.total_paisa, { isolateLtr: false })}.`,
      },
      {
        time: hasReceipt ? "Receipt" : "Pending",
        state:
          order.payment_status === "VERIFIED"
            ? ("done" as const)
            : ("warn" as const),
        text:
          order.payment_status === "VERIFIED"
            ? t.verifiedAgainstRecordsBody
            : order.payment_status === "CONFLICT"
              ? t.conflictDetectedBody
              : `${t.merchantMatchRequiredTitle}: ${t.merchantMatchRequiredBody}`,
      },
      {
        time:
          order.status === "APPROVED" ||
          order.status === "DISPATCHED" ||
          order.status === "DELIVERED"
            ? "Approved"
            : "Guard",
        state:
          order.status === "APPROVED" ||
          order.status === "DISPATCHED" ||
          order.status === "DELIVERED"
            ? ("done" as const)
            : ("pending" as const),
        text:
          order.status === "DISPATCHED" || order.status === "DELIVERED"
            ? `${t.dispatchDispatched} (${t.courierSimulatedNote.toLowerCase()}).`
            : order.status === "APPROVED"
              ? "Human dispatch approval recorded. Ready for simulated courier dispatch."
              : "Dispatch guard active: requires verified payment + explicit human approval.",
      },
    ];
  }, [
    order,
    hasReceipt,
    t.verifiedAgainstRecordsBody,
    t.conflictDetectedBody,
    t.merchantMatchRequiredTitle,
    t.merchantMatchRequiredBody,
    t.dispatchDispatched,
    t.courierSimulatedNote,
  ]);

  const error = !isPreview ? (orderQuery.error as ApiError | null) : null;

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      {/* Minimal Centered Top Bar */}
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
        <View style={styles.navCenter}>
          <Text style={styles.navTitle} numberOfLines={1}>
            {t.orderHeader} <TranslatedText text={"Details"} leading />
          </Text>
          {isPreview ? (
            <Text style={styles.navSub}>
              <TranslatedText text={"Preview · Simulated"} />
            </Text>
          ) : null}
        </View>
        <View style={styles.backBtn} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={!isPreview && orderQuery.isRefetching}
            onRefresh={() => {
              setConflictBanner(null);
              void orderQuery.refetch();
              void graphQuery.refetch();
            }}
            tintColor={colors.ink}
          />
        }
      >
        <ModeAndStatusBanners isOffline={isOffline} />

        {conflictBanner ? (
          <View style={styles.conflictBox} accessibilityRole="alert">
            <AppIcon name="refresh" size={17} color={colors.amber} />
            <Text style={styles.conflictText}>{conflictBanner}</Text>
          </View>
        ) : null}

        {error ? (
          <ErrorCard
            message={error.message}
            requestId={error.requestId}
            onRetry={() => void orderQuery.refetch()}
          />
        ) : null}

        {!isPreview && orderQuery.isLoading ? (
          <View style={styles.stack}>
            <SkeletonBlock height={88} />
            <SkeletonBlock height={160} />
            <SkeletonBlock height={150} />
          </View>
        ) : !order ? (
          <EmptyCard icon="receipt" message="Order not found." />
        ) : (
          <>
            {/* Order Header Row */}
            <View style={[styles.idHeaderRow, isRtl && styles.rowRtl]}>
              <View style={styles.pkgIconCircle}>
                <AppIcon
                  name="package"
                  size={20}
                  color={colors.ink}
                  strokeWidth={2}
                />
              </View>
              <View style={styles.flex}>
                <Text style={[styles.mutedCaption, isRtl && styles.textRtl]}>
                  <TranslatedText text={"Order ID"} />
                </Text>
                <Text style={[styles.orderCodeBig, isRtl && styles.textRtl]}>
                  {formatOrderCode(order.id)}
                </Text>
              </View>
              <StatusPill
                label={paymentLabel}
                tone={paymentStatusTone(order.payment_status)}
              />
            </View>

            {/* Geometrically Centered 4-Stage Trust Stepper */}
            <OrderTrustStepper order={order} />

            {/* Immediate Blocker & Next Safe Action Card */}
            <View
              style={[
                styles.outerTray,
                order.payment_status === "CONFLICT" && {
                  backgroundColor: colors.redBg,
                  borderColor: colors.redBorder,
                  borderWidth: 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.trayTitle,
                  { color: colors.textPrimary, fontWeight: "700" },
                  isRtl && styles.textRtl,
                ]}
              >
                {t.nextSafeAction}
              </Text>
              <Text
                style={[
                  { ...typography.body, color: colors.textSecondary },
                  isRtl && styles.textRtl,
                ]}
              >
                {order.status === "DELIVERED"
                  ? isRtl
                    ? "یہ آرڈر ڈیلیور ہو چکا ہے۔ مزید کوئی کارروائی درکار نہیں۔"
                    : "Order is delivered. No further action required."
                  : order.status === "DISPATCHED"
                    ? isRtl
                      ? "نقلی کوریئر کے ذریعے روانہ شدہ۔ گاہک کو ملنے پر ڈیلیور شدہ نشان زد کریں۔"
                      : "Dispatched via simulated courier. Mark delivered once received."
                    : order.status === "APPROVED"
                      ? isRtl
                        ? "سیلر کی منظوری درج ہو چکی ہے۔ اب نقلی کوریئر ڈسپیچ کی تصدیق کریں۔"
                        : "Seller approval recorded. Confirm simulated courier dispatch when packed."
                      : guard?.canApproveDispatch
                        ? order.payment_mode === "COD"
                          ? isRtl
                            ? "کیش آن ڈیلیوری آرڈر۔ پیکنگ اور ڈسپیچ سے پہلے سیلر منظوری درج کریں۔"
                            : "Cash on delivery order. Record seller approval before dispatch."
                          : isRtl
                            ? "ادائیگی مرچنٹ ریکارڈ سے تصدیق شدہ ہے۔ اب ڈسپیچ کی انسانی منظوری دیں۔"
                            : "Payment verified against merchant records. Record human approval to unlock dispatch."
                        : order.payment_status === "CONFLICT"
                          ? t.conflictDetectedBody
                          : `${t.merchantMatchRequiredBody} ${t.importOrConfirmHint}`}
              </Text>
            </View>

            {actionError ? <ErrorCard message={actionError} /> : null}

            {/* Primary Jet-Black Pill CTA + Guarded Pill */}
            <View style={styles.ctaStack}>
              {order.payment_status !== "VERIFIED" &&
              order.payment_mode === "PREPAID" ? (
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: "/order/payment-review",
                      params: { orderId: order.id },
                    })
                  }
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.blackPillBtn,
                    pressed && styles.pressed,
                  ]}
                >
                  <AppIcon
                    name="shield-check"
                    size={18}
                    color={colors.textOnPrimary}
                  />
                  <Text style={styles.blackPillText}>
                    {t.reviewPaymentDetails}
                  </Text>
                </Pressable>
              ) : null}

              {order.status !== "APPROVED" &&
              order.status !== "DISPATCHED" &&
              order.status !== "DELIVERED" &&
              order.status !== "CANCELLED" ? (
                <Pressable
                  onPress={() => setSheetKind("approve_dispatch")}
                  disabled={!guard?.canApproveDispatch}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !guard?.canApproveDispatch }}
                  style={({ pressed }) => [
                    guard?.canApproveDispatch
                      ? styles.blackPillBtn
                      : styles.lockedPillBtn,
                    pressed && guard?.canApproveDispatch && styles.pressed,
                  ]}
                >
                  <AppIcon
                    name={guard?.canApproveDispatch ? "check-circle" : "lock"}
                    size={16}
                    color={
                      guard?.canApproveDispatch
                        ? colors.textOnPrimary
                        : colors.textSecondary
                    }
                  />
                  <Text
                    style={
                      guard?.canApproveDispatch
                        ? styles.blackPillText
                        : styles.lockedPillText
                    }
                    numberOfLines={1}
                  >
                    {guard?.canApproveDispatch
                      ? t.approveDispatch
                      : `${t.approveDispatch} · Verification required`}
                  </Text>
                </Pressable>
              ) : null}

              {order.status !== "APPROVED" &&
              order.status !== "DISPATCHED" &&
              order.status !== "DELIVERED" &&
              order.status !== "CANCELLED" &&
              !guard?.canApproveDispatch ? (
                <Text
                  style={[
                    { ...typography.caption, color: colors.textSecondary },
                    isRtl && styles.textRtl,
                  ]}
                >
                  {isOffline
                    ? t.offlineBanner
                    : isRtl
                      ? "ڈسپیچ منظوری اس وقت تک بند ہے جب تک ادائیگی تصدیق شدہ مرچنٹ ریکارڈ سے میل نہ کھائے (INV-3)۔"
                      : "Approve dispatch is disabled until payment matches a confirmed merchant record (INV-3)."}
                </Text>
              ) : null}

              {order.status === "APPROVED" ? (
                <Pressable
                  onPress={() => setSheetKind("dispatch")}
                  disabled={!guard?.canDispatch}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.blackPillBtn,
                    !guard?.canDispatch && styles.disabled,
                    pressed && styles.pressed,
                  ]}
                >
                  <AppIcon
                    name="package"
                    size={18}
                    color={colors.textOnPrimary}
                  />
                  <Text style={styles.blackPillText}>{t.dispatchOrder}</Text>
                </Pressable>
              ) : null}

              {order.status === "DISPATCHED" ? (
                <Pressable
                  onPress={() => deliverMutation.mutate()}
                  disabled={!guard?.canDeliver || deliverMutation.isPending}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.blackPillBtn,
                    (!guard?.canDeliver || deliverMutation.isPending) &&
                      styles.disabled,
                    pressed && styles.pressed,
                  ]}
                >
                  <AppIcon
                    name="check-circle"
                    size={18}
                    color={colors.textOnPrimary}
                  />
                  <Text style={styles.blackPillText}>{t.markDelivered}</Text>
                </Pressable>
              ) : null}
            </View>

            {graphQuery.data && (
              <View style={styles.outerTray}>
                {graphQuery.data.explanations.length > 0 ? (
                  <View style={styles.innerWhiteCard}>
                    <Text
                      style={[
                        styles.trayTitle,
                        { color: colors.textPrimary, fontWeight: "700" },
                        isRtl && styles.textRtl,
                      ]}
                    >
                      {isRtl ? "شواہد کی وضاحت" : "Investigation summary"}
                    </Text>
                    {graphQuery.data.explanations.map((exp, idx) => (
                      <Text
                        key={idx}
                        style={[
                          { ...typography.body, color: colors.textSecondary },
                          isRtl && styles.textRtl,
                        ]}
                      >
                        {exp}
                      </Text>
                    ))}
                  </View>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showGraphMap }}
                  onPress={() => setShowGraphMap((v) => !v)}
                  style={{
                    minHeight: touchTarget.minHeight,
                    justifyContent: "center",
                    paddingHorizontal: 4,
                  }}
                >
                  <Text
                    style={{
                      ...typography.caption,
                      fontWeight: "700",
                      color: colors.accentBlue,
                    }}
                  >
                    {showGraphMap
                      ? isRtl
                        ? "تکنیکی شواہد کا نقشہ چھپائیں"
                        : "Hide technical details (evidence graph)"
                      : isRtl
                        ? "تکنیکی تفصیل دیکھیں (شواہد کا نقشہ)"
                        : "Show technical details (evidence graph)"}
                  </Text>
                </Pressable>
                {showGraphMap ? <EvidenceMap graph={graphQuery.data} /> : null}
              </View>
            )}
            <ReceiptObservations
              key={`observations-${order.id}`}
              evidenceIds={(graphQuery.data?.nodes ?? [])
                .filter((node) => node.kind === "receipt")
                .map((node) => node.ref_id)}
            />
            <PackingSlip key={`${order.id}-${order.version}`} order={order} />
            <OrderConversationLink
              key={`link-${sellerId}-${order.id}-${order.version}`}
              order={order}
              linked={() => {
                void graphQuery.refetch();
              }}
            />
            {/* Nested Tray Card: Order & Payment Evidence */}
            <View style={styles.outerTray}>
              <View style={[styles.trayHeader, isRtl && styles.rowRtl]}>
                <AppIcon
                  name="receipt"
                  size={15}
                  color={colors.textSecondary}
                />
                <Text style={styles.trayTitle}>
                  <TranslatedText text={"Order & Payment Evidence"} />
                </Text>
              </View>

              <View style={styles.innerWhiteCard}>
                <View style={[styles.kvRow, isRtl && styles.rowRtl]}>
                  <Text style={styles.kvKey}>{t.customerLabel}</Text>
                  <Text style={styles.kvVal}>{customerName}</Text>
                </View>

                {order.items.map((item, idx) => {
                  const name = isPreview
                    ? (directory.productNames[item.product_id] ??
                      item.product_id)
                    : (directory.productNames[item.product_id] ??
                      `Product ${item.product_id.slice(0, 8)}`);
                  return (
                    <View
                      key={`${item.product_id}-${idx}`}
                      style={[styles.kvRow, isRtl && styles.rowRtl]}
                    >
                      <Text style={styles.kvKey}>
                        {idx === 0 ? "Item" : `Item ${idx + 1}`}
                      </Text>
                      <Text style={styles.kvVal}>
                        {name} × {item.quantity}
                      </Text>
                    </View>
                  );
                })}

                <View style={[styles.kvRow, isRtl && styles.rowRtl]}>
                  <Text style={styles.kvKey}>{t.totalLabel}</Text>
                  <Text style={styles.kvValStrong}>
                    {formatPkr(order.total_paisa)}
                  </Text>
                </View>

                <View style={[styles.kvRow, isRtl && styles.rowRtl]}>
                  <Text style={styles.kvKey}>
                    <TranslatedText text={"Fulfillment"} />
                  </Text>
                  <Text style={styles.kvVal}>
                    {formatOrderStatusLabel(order.status)}
                    {(shipmentQuery.data?.courier ??
                    shipmentQuery.data?.carrier)
                      ? ` (${String(shipmentQuery.data?.courier ?? shipmentQuery.data?.carrier)})`
                      : ""}
                  </Text>
                </View>

                <View style={[styles.kvRow, isRtl && styles.rowRtl]}>
                  <Text style={styles.kvKey}>{t.versionLabel}</Text>
                  <Text style={styles.kvVal}>
                    v{order.version}{" "}
                    <TranslatedText text={"· Evidence v"} leading />
                    {order.evidence_version}
                  </Text>
                </View>

                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: "/order/payment-review",
                      params: { orderId: order.id },
                    })
                  }
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.evidenceLinkRow,
                    isRtl && styles.rowRtl,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.evidenceLinkLabel}>
                    {hasReceipt ? t.receiptUploaded : t.noReceiptYet}
                  </Text>
                  <View style={[styles.rowCenter, isRtl && styles.rowRtl]}>
                    <Text style={styles.evidenceLinkCta}>{t.viewReceipt}</Text>
                    <AppIcon
                      name={isRtl ? "chevron-left" : "chevron-right"}
                      size={15}
                      color={colors.ink}
                    />
                  </View>
                </Pressable>
              </View>
            </View>

            {/* Simulated Shipment Timestamps Card */}
            {shipmentQuery.data ? (
              <View style={styles.outerTray}>
                <View style={[styles.trayHeader, isRtl && styles.rowRtl]}>
                  <AppIcon
                    name="package"
                    size={15}
                    color={colors.textSecondary}
                  />
                  <Text style={styles.trayTitle}>{t.shipmentTitle}</Text>
                </View>
                <View style={styles.innerWhiteCard}>
                  <View style={[styles.kvRow, isRtl && styles.rowRtl]}>
                    <Text style={styles.kvKey}>
                      {isRtl ? "کوریئر (نقلی)" : "Courier (simulated)"}
                    </Text>
                    <Text style={styles.kvVal}>
                      {String(
                        shipmentQuery.data.courier ??
                          shipmentQuery.data.carrier ??
                          "SimulatedCourier",
                      )}
                    </Text>
                  </View>
                  {shipmentQuery.data.tracking_number ||
                  shipmentQuery.data.tracking_id ? (
                    <View style={[styles.kvRow, isRtl && styles.rowRtl]}>
                      <Text style={styles.kvKey}>
                        {isRtl ? "ٹریکنگ نمبر" : "Tracking number"}
                      </Text>
                      <Text selectable style={styles.kvValStrong}>
                        {String(
                          shipmentQuery.data.tracking_number ??
                            shipmentQuery.data.tracking_id,
                        )}
                      </Text>
                    </View>
                  ) : null}
                  {shipmentQuery.data.approved_at ? (
                    <View style={[styles.kvRow, isRtl && styles.rowRtl]}>
                      <Text style={styles.kvKey}>
                        {isRtl ? "منظوری کا وقت" : "Approved at"}
                      </Text>
                      <Text style={styles.kvVal}>
                        {String(shipmentQuery.data.approved_at)}
                      </Text>
                    </View>
                  ) : null}
                  {shipmentQuery.data.dispatched_at ? (
                    <View style={[styles.kvRow, isRtl && styles.rowRtl]}>
                      <Text style={styles.kvKey}>
                        {isRtl ? "روانگی کا وقت" : "Dispatched at"}
                      </Text>
                      <Text style={styles.kvVal}>
                        {String(shipmentQuery.data.dispatched_at)}
                      </Text>
                    </View>
                  ) : null}
                  {shipmentQuery.data.delivered_at ? (
                    <View style={[styles.kvRow, isRtl && styles.rowRtl]}>
                      <Text style={styles.kvKey}>
                        {isRtl ? "ڈیلیوری کا وقت" : "Delivered at"}
                      </Text>
                      <Text style={styles.kvVal}>
                        {String(shipmentQuery.data.delivered_at)}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            ) : null}

            {/* Customer Contact Capsule */}
            <View style={[styles.contactPillCard, isRtl && styles.rowRtl]}>
              <View
                style={[
                  styles.contactAvatar,
                  {
                    backgroundColor: avatarTone.bg,
                    borderColor: avatarTone.border,
                  },
                ]}
              >
                <Text
                  style={[styles.contactAvatarText, { color: avatarTone.text }]}
                >
                  {initials || "CU"}
                </Text>
              </View>
              <View style={styles.flex}>
                <Text
                  style={[styles.contactName, isRtl && styles.textRtl]}
                  numberOfLines={1}
                >
                  {customerName}
                </Text>
                <Text
                  style={[styles.contactSub, isRtl && styles.textRtl]}
                  numberOfLines={1}
                >
                  {t.customerLabel}{" "}
                  <TranslatedText text={"· Simulated chat"} leading />
                </Text>
              </View>

              <Pressable
                onPress={() => {
                  if (linkedPreviewConv) {
                    router.push({
                      pathname: "/chat/[id]",
                      params: {
                        id: linkedPreviewConv.conversation.id,
                        customerName,
                        orderId: order.id,
                      },
                    });
                  } else {
                    router.push("/(tabs)/inbox");
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel={copy("Open customer conversation")}
                style={({ pressed }) => [
                  styles.whiteCircleBtn,
                  pressed && styles.pressed,
                ]}
              >
                <AppIcon name="message-circle" size={17} color={colors.ink} />
              </Pressable>

              <Pressable
                onPress={() => router.push("/more/records")}
                accessibilityRole="button"
                accessibilityLabel={t.reviewMerchantRecords}
                style={({ pressed }) => [
                  styles.blackCircleBtn,
                  pressed && styles.pressed,
                ]}
              >
                <AppIcon
                  name="file-text"
                  size={17}
                  color={colors.textOnPrimary}
                />
              </Pressable>
            </View>

            {/* Bottom Vertical Timeline Sheet Card */}
            <View style={styles.timelineCard}>
              <View style={styles.sheetGrabber} />
              {timelineEvents.map((ev, index) => {
                const isLast = index === timelineEvents.length - 1;
                return (
                  <View
                    key={index}
                    style={[styles.tlRow, isRtl && styles.rowRtl]}
                  >
                    <View style={styles.tlTimeCol}>
                      <Text style={styles.tlTime}>{ev.time}</Text>
                    </View>

                    <View style={styles.tlRailCol}>
                      {ev.state === "done" ? (
                        <View style={styles.tlDotDone}>
                          <AppIcon
                            name="check"
                            size={11}
                            color={colors.textOnPrimary}
                            strokeWidth={3}
                          />
                        </View>
                      ) : ev.state === "warn" ? (
                        <View style={styles.tlDotWarn}>
                          <AppIcon
                            name="clock"
                            size={10}
                            color={colors.textOnPrimary}
                            strokeWidth={2.6}
                          />
                        </View>
                      ) : (
                        <View style={styles.tlDotHollow} />
                      )}
                      {!isLast ? <View style={styles.tlLine} /> : null}
                    </View>

                    <View style={styles.tlBodyCol}>
                      <Text style={[styles.tlText, isRtl && styles.textRtl]}>
                        {ev.text}
                      </Text>
                    </View>
                  </View>
                );
              })}

              <Text style={styles.simulatedFoot}>{t.courierSimulatedNote}</Text>
            </View>

            {/* Cancel Unshipped Order */}
            {order.status !== "DISPATCHED" &&
            order.status !== "DELIVERED" &&
            order.status !== "CANCELLED" &&
            order.status !== "EXPIRED" ? (
              <Pressable
                onPress={() => cancelMutation.mutate()}
                disabled={isOffline || cancelMutation.isPending}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.cancelPillBtn,
                  isOffline && styles.disabled,
                  pressed && styles.pressed,
                ]}
              >
                <AppIcon name="ban" size={15} color={colors.red} />
                <Text style={styles.cancelPillText}>
                  <TranslatedText
                    text={"Cancel order & release reserved stock"}
                  />
                </Text>
              </Pressable>
            ) : null}
          </>
        )}
      </ScrollView>

      {order && sheetKind ? (
        <ApprovalSheet
          visible
          kind={sheetKind}
          order={order}
          submitting={approveMutation.isPending || dispatchMutation.isPending}
          errorMessage={actionError}
          onCancel={() => {
            setSheetKind(null);
            setActionError(null);
          }}
          onConfirm={() => {
            if (sheetKind === "approve_dispatch") {
              approveMutation.mutate();
            } else {
              dispatchMutation.mutate();
            }
          }}
        />
      ) : null}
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
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  navCenter: {
    flex: 1,
    alignItems: "center",
  },
  navTitle: {
    ...typography.screenTitle,
    color: colors.textPrimary,
  },
  navSub: {
    ...typography.micro,
    color: colors.textSecondary,
    marginTop: 1,
  },
  content: {
    paddingHorizontal: spacing.screen,
    paddingTop: 6,
    paddingBottom: spacing.xl,
    gap: 16,
  },
  stack: {
    gap: spacing.sm,
  },
  rowRtl: {
    flexDirection: "row-reverse",
  },
  rowCenter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  textRtl: {
    textAlign: "right",
  },
  conflictBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.amberBg,
    borderColor: colors.amberBorder,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  conflictText: {
    ...typography.caption,
    color: colors.amber,
    flex: 1,
  },
  idHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  pkgIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.tray,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  mutedCaption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  orderCodeBig: {
    ...typography.sectionTitle,
    fontSize: 16,
    color: colors.textPrimary,
    marginTop: 1,
  },
  ctaStack: {
    gap: 8,
  },
  blackPillBtn: {
    minHeight: 52,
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
    fontWeight: "700",
    color: colors.textOnPrimary,
  },
  lockedPillBtn: {
    minHeight: 46,
    borderRadius: radius.pill,
    backgroundColor: colors.tray,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: spacing.md,
  },
  lockedPillText: {
    ...typography.caption,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  outerTray: {
    backgroundColor: colors.tray,
    borderRadius: radius.xl - 4,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    gap: 10,
  },
  trayHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: 6,
    paddingTop: 2,
  },
  trayTitle: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: "600",
  },
  innerWhiteCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg - 4,
    padding: spacing.md,
    gap: 12,
  },
  kvRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  kvKey: {
    ...typography.body,
    color: colors.textSecondary,
  },
  kvVal: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
    fontWeight: "600",
    flexShrink: 1,
    textAlign: "right",
  },
  kvValStrong: {
    ...typography.cardTitle,
    color: colors.textPrimary,
    fontWeight: "700",
  },
  evidenceLinkRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    minHeight: 38,
  },
  evidenceLinkLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  evidenceLinkCta: {
    ...typography.caption,
    color: colors.ink,
    fontWeight: "700",
  },
  contactPillCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.tray,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingVertical: 9,
    paddingHorizontal: 11,
  },
  contactAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  contactAvatarText: {
    ...typography.bodyMedium,
    fontWeight: "700",
  },
  contactName: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  contactSub: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  whiteCircleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  blackCircleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  timelineCard: {
    backgroundColor: colors.tray,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xl - 2,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    gap: 4,
  },
  sheetGrabber: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderStrong,
    alignSelf: "center",
    marginBottom: spacing.sm,
  },
  tlRow: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: spacing.sm,
  },
  tlTimeCol: {
    width: 62,
    paddingTop: 1,
  },
  tlTime: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  tlRailCol: {
    alignItems: "center",
    width: 22,
  },
  tlDotDone: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  tlDotWarn: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.amber,
    alignItems: "center",
    justifyContent: "center",
  },
  tlDotHollow: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: "#C2C7D4",
    backgroundColor: colors.surface,
    marginTop: 1,
  },
  tlLine: {
    flex: 1,
    width: 1.5,
    backgroundColor: colors.borderStrong,
    minHeight: 24,
    marginVertical: 3,
  },
  tlBodyCol: {
    flex: 1,
    paddingBottom: spacing.md,
  },
  tlText: {
    ...typography.caption,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  simulatedFoot: {
    ...typography.micro,
    color: colors.textMuted,
    textAlign: "center",
    marginTop: 2,
  },
  cancelPillBtn: {
    minHeight: 46,
    borderRadius: radius.pill,
    backgroundColor: colors.redBg,
    borderWidth: 1,
    borderColor: colors.redBorder,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  cancelPillText: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.red,
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.8,
  },
});
