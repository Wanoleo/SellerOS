import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { OrderView } from "../api/types";
import { useI18n } from "../i18n/context";
import { colors, typography } from "../theme/tokens";
import { formatPaymentModeLabel } from "../utils/displayLabels";
import { AppIcon } from "./AppIcon";

export type StepState = "done" | "active" | "warning" | "conflict" | "upcoming";

interface StepItem {
  key: string;
  label: string;
  sublabel: string;
  state: StepState;
}

function isReached(state: StepState): boolean {
  return state !== "upcoming";
}

/**
 * Geometrically centered multi-step Trust Layer progress track.
 * Each column owns both its node, left/right half-connectors, and centered caption,
 * guaranteeing pixel-exact label alignment at every viewport width.
 */
export function OrderTrustStepper({
  order,
  compact = false,
}: {
  order: OrderView;
  compact?: boolean;
}) {
  const { isRtl } = useI18n();

  const isCod =
    order.payment_mode === "COD" && order.payment_status === "NOT_REQUIRED";
  const isPaymentVerified = order.payment_status === "VERIFIED";
  const isPaymentClearedForApproval = isPaymentVerified || isCod;
  const isConflict =
    order.payment_status === "CONFLICT" || order.payment_status === "REJECTED";
  const isApproved =
    order.status === "APPROVED" ||
    order.status === "DISPATCHED" ||
    order.status === "DELIVERED";
  const isDispatched =
    order.status === "DISPATCHED" || order.status === "DELIVERED";

  const paymentStepState: StepState = isPaymentVerified
    ? "done"
    : isCod
      ? "active"
      : isConflict
        ? "conflict"
        : "warning";

  const approvalStepState: StepState = isApproved
    ? "done"
    : isPaymentClearedForApproval
      ? "active"
      : "upcoming";

  const dispatchStepState: StepState = isDispatched
    ? "done"
    : isApproved
      ? "active"
      : "upcoming";

  const steps: StepItem[] = compact
    ? [
        {
          key: "confirmed",
          label: isRtl ? "تصدیق شدہ" : "Confirmed",
          sublabel: formatPaymentModeLabel(order.payment_mode),
          state: "done",
        },
        {
          key: "payment",
          label: isCod
            ? isRtl
              ? "کیش آن ڈیلیوری"
              : "COD"
            : isPaymentVerified
              ? isRtl
                ? "ادائیگی تصدیق شدہ"
                : "Verified"
              : isConflict
                ? isRtl
                  ? "تضاد"
                  : "Conflict"
                : isRtl
                  ? "جائزہ"
                  : "Review",
          sublabel: isCod
            ? isRtl
              ? "ڈیلیوری پر وصولی"
              : "Collect on delivery"
            : isPaymentVerified
              ? isRtl
                ? "ریکارڈ مطابق"
                : "Matched"
              : isRtl
                ? "رسید ہولڈ"
                : "Receipt hold",
          state: paymentStepState,
        },
        {
          key: "dispatch",
          label:
            order.status === "DELIVERED"
              ? isRtl
                ? "ڈیلیور شدہ"
                : "Delivered"
              : isDispatched
                ? isRtl
                  ? "روانہ شدہ"
                  : "Dispatched"
                : isApproved
                  ? isRtl
                    ? "منظور شدہ"
                    : "Approved"
                  : isRtl
                    ? "ڈسپیچ"
                    : "Dispatch",
          sublabel: isDispatched
            ? isRtl
              ? "نقلی"
              : "Simulated"
            : isApproved
              ? isRtl
                ? "تیار"
                : "Ready"
              : isRtl
                ? "محفوظ گارڈ"
                : "Guarded",
          state: isDispatched ? "done" : isApproved ? "active" : "upcoming",
        },
      ]
    : [
        {
          key: "confirmed",
          label: isRtl ? "تصدیق شدہ" : "Confirmed",
          sublabel: `Order v${order.version}`,
          state: "done",
        },
        {
          key: "payment",
          label: isCod
            ? isRtl
              ? "کیش آن ڈیلیوری"
              : "COD"
            : isPaymentVerified
              ? isRtl
                ? "مطابق"
                : "Matched"
              : isConflict
                ? isRtl
                  ? "تضاد"
                  : "Conflict"
                : isRtl
                  ? "مطابقت درکار"
                  : "Needs match",
          sublabel: isCod
            ? isRtl
              ? "ڈیلیوری پر وصولی"
              : "Collect on delivery"
            : isPaymentVerified
              ? isRtl
                ? "ریکارڈ درست"
                : "Records OK"
              : isRtl
                ? "ہولڈ پر"
                : "On hold",
          state: paymentStepState,
        },
        {
          key: "approved",
          label: isRtl ? "منظور شدہ" : "Approved",
          sublabel: isApproved
            ? isRtl
              ? "انسانی منظوری"
              : "Human OK"
            : isRtl
              ? "درکار"
              : "Required",
          state: approvalStepState,
        },
        {
          key: "dispatched",
          label:
            order.status === "DELIVERED"
              ? isRtl
                ? "ڈیلیور شدہ"
                : "Delivered"
              : isRtl
                ? "روانہ شدہ"
                : "Dispatched",
          sublabel: isRtl ? "نقلی" : "Simulated",
          state: dispatchStepState,
        },
      ];

  return (
    <View
      accessible
      accessibilityRole="summary"
      accessibilityLabel={`Order progress: ${steps.map((s) => `${s.label} (${s.sublabel})`).join(", ")}`}
      style={[styles.columnsRow, isRtl && styles.rowRtl]}
    >
      {steps.map((step, index) => {
        const isFirst = index === 0;
        const isLast = index === steps.length - 1;
        const prevStep = index > 0 ? steps[index - 1] : undefined;
        const nextStep =
          index < steps.length - 1 ? steps[index + 1] : undefined;

        const leftSolid = Boolean(
          prevStep && isReached(prevStep.state) && isReached(step.state),
        );
        const rightSolid = Boolean(
          nextStep && isReached(step.state) && isReached(nextStep.state),
        );

        return (
          <View key={step.key} style={styles.stepColumn}>
            <View style={styles.nodeTrackBox}>
              {!isFirst ? (
                <View
                  style={[
                    styles.halfLine,
                    isRtl ? styles.halfRight : styles.halfLeft,
                    leftSolid ? styles.lineSolid : styles.lineMuted,
                  ]}
                />
              ) : null}

              {!isLast ? (
                <View
                  style={[
                    styles.halfLine,
                    isRtl ? styles.halfLeft : styles.halfRight,
                    rightSolid ? styles.lineSolid : styles.lineMuted,
                  ]}
                />
              ) : null}

              <View style={styles.nodeCenterWrap}>
                <StepNode state={step.state} />
              </View>
            </View>

            <Text style={styles.stepLabel} numberOfLines={1}>
              {step.label}
            </Text>
            <Text style={styles.stepSub} numberOfLines={1}>
              {step.sublabel}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function StepNode({ state }: { state: StepState }) {
  if (state === "done") {
    return (
      <View style={styles.nodeDoneRing}>
        <View style={styles.nodeDoneInner}>
          <AppIcon
            name="check"
            size={11}
            color={colors.textOnPrimary}
            strokeWidth={3}
          />
        </View>
      </View>
    );
  }
  if (state === "active") {
    return (
      <View style={styles.nodeActiveRing}>
        <View style={styles.nodeActiveDot} />
      </View>
    );
  }
  if (state === "warning") {
    return (
      <View style={[styles.nodeStatusRing, { borderColor: colors.amber }]}>
        <View
          style={[styles.nodeStatusInner, { backgroundColor: colors.amber }]}
        >
          <AppIcon
            name="clock"
            size={10}
            color={colors.textOnPrimary}
            strokeWidth={2.6}
          />
        </View>
      </View>
    );
  }
  if (state === "conflict") {
    return (
      <View style={[styles.nodeStatusRing, { borderColor: colors.red }]}>
        <View style={[styles.nodeStatusInner, { backgroundColor: colors.red }]}>
          <AppIcon
            name="x"
            size={10}
            color={colors.textOnPrimary}
            strokeWidth={2.8}
          />
        </View>
      </View>
    );
  }
  return <View style={styles.nodeUpcoming} />;
}

const styles = StyleSheet.create({
  columnsRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingTop: 2,
  },
  rowRtl: {
    flexDirection: "row-reverse",
  },
  stepColumn: {
    flex: 1,
    alignItems: "center",
  },
  nodeTrackBox: {
    width: "100%",
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  halfLine: {
    position: "absolute",
    top: 13,
    height: 2.5,
  },
  halfLeft: {
    left: 0,
    right: "50%",
  },
  halfRight: {
    left: "50%",
    right: 0,
  },
  lineSolid: {
    backgroundColor: colors.ink,
  },
  lineMuted: {
    backgroundColor: "#DDE1EA",
  },
  nodeCenterWrap: {
    zIndex: 2,
    backgroundColor: "transparent",
  },
  nodeDoneRing: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  nodeDoneInner: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  nodeActiveRing: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  nodeActiveDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.ink,
  },
  nodeStatusRing: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  nodeStatusInner: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  nodeUpcoming: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#D2D6E0",
    borderWidth: 3,
    borderColor: colors.surface,
  },
  stepLabel: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: "600",
    textAlign: "center",
    marginTop: 5,
  },
  stepSub: {
    ...typography.micro,
    color: colors.textSecondary,
    textAlign: "center",
    marginTop: 1,
  },
});
