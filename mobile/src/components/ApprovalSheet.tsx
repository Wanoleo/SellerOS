import { formatOrderCode } from "../../src/utils/displayLabels";
import React from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { OrderView } from "../api/types";
import { useI18n } from "../i18n/context";
import {
  colors,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../theme/tokens";
import { formatPkr } from "../utils/money";
import { AppIcon } from "./AppIcon";

export interface ApprovalSheetProps {
  visible: boolean;
  kind: "approve_dispatch" | "dispatch";
  order: OrderView;
  submitting: boolean;
  errorMessage?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ApprovalSheet({
  visible,
  kind,
  order,
  submitting,
  errorMessage,
  onCancel,
  onConfirm,
}: ApprovalSheetProps) {
  const { t, isRtl } = useI18n();

  const isApprove = kind === "approve_dispatch";
  const isCod =
    order.payment_mode === "COD" || order.payment_status === "NOT_REQUIRED";
  const title = isApprove ? t.approvalSheetTitle : t.dispatchSheetTitle;
  const consequence = isApprove
    ? t.approvalConsequenceBody
    : t.dispatchConsequenceBody;
  const ctaLabel = isApprove ? t.approvalConfirmCta : t.dispatchConfirmCta;
  const paymentEvidenceSummary = isCod
    ? isRtl
      ? "کیش آن ڈیلیوری — ادائیگی ڈیلیوری کے وقت وصول کی جائے گی (پری پیڈ تصدیق نہیں)"
      : "Cash on delivery — payment collected on delivery (not prepaid)"
    : t.approvalEvidenceSummary;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={submitting ? undefined : onCancel}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.handle} />

          <View style={[styles.header, isRtl && styles.rowRtl]}>
            <View style={[styles.titleRow, isRtl && styles.rowRtl]}>
              <View style={styles.iconCircle}>
                <AppIcon
                  name={isApprove ? "shield-check" : "package"}
                  size={19}
                  color={colors.ink}
                />
              </View>
              <Text style={styles.title}>{title}</Text>
            </View>
            <Pressable
              onPress={onCancel}
              disabled={submitting}
              accessibilityRole="button"
              accessibilityLabel={t.close}
              style={styles.closeBtn}
            >
              <AppIcon name="x" size={18} color={colors.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.tray}>
            <View style={styles.summaryInner}>
              <Text style={[styles.summaryLine, isRtl && styles.textRtl]}>
                {t.orderHeader} {formatOrderCode(order.id)} ·{" "}
                {formatPkr(order.total_paisa)}
              </Text>
              <Text style={[styles.summaryMeta, isRtl && styles.textRtl]}>
                {t.versionLabel}: v{order.version} · {t.evidenceVersionLabel}: v
                {order.evidence_version}
              </Text>
              <Text
                style={[
                  styles.summaryVerified,
                  isCod && { color: colors.textSecondary },
                  isRtl && styles.textRtl,
                ]}
              >
                {paymentEvidenceSummary}
              </Text>
            </View>
          </View>

          <View style={styles.consequenceBox}>
            <Text style={[styles.consequenceHeading, isRtl && styles.textRtl]}>
              {t.approvalConsequenceTitle}
            </Text>
            <Text style={[styles.consequenceBody, isRtl && styles.textRtl]}>
              {consequence}
            </Text>
          </View>

          {errorMessage ? (
            <View style={styles.errorBox} accessibilityRole="alert">
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          <View style={styles.actions}>
            <Pressable
              onPress={onConfirm}
              disabled={submitting}
              accessibilityRole="button"
              accessibilityState={{ disabled: submitting, busy: submitting }}
              style={({ pressed }) => [
                styles.primaryBtn,
                submitting && styles.disabledBtn,
                pressed && !submitting && styles.pressed,
              ]}
            >
              {submitting ? (
                <ActivityIndicator color={colors.textOnPrimary} />
              ) : (
                <Text style={styles.primaryBtnText}>{ctaLabel}</Text>
              )}
            </Pressable>

            <Pressable
              onPress={onCancel}
              disabled={submitting}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.secondaryBtn,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.secondaryBtnText}>{t.cancel}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 17, 21, 0.42)",
    justifyContent: "flex-end",
    ...Platform.select({
      web: {
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
      } as unknown as object,
      default: {},
    }),
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
    gap: spacing.md,
  },
  handle: {
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderStrong,
    alignSelf: "center",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  rowRtl: {
    flexDirection: "row-reverse",
  },
  textRtl: {
    textAlign: "right",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    flex: 1,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.tray,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    ...typography.sectionTitle,
    color: colors.textPrimary,
  },
  closeBtn: {
    minWidth: touchTarget.minWidth,
    minHeight: touchTarget.minHeight,
    borderRadius: 22,
    backgroundColor: colors.tray,
    alignItems: "center",
    justifyContent: "center",
  },
  tray: {
    backgroundColor: colors.tray,
    borderRadius: radius.lg,
    padding: 10,
  },
  summaryInner: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
    gap: 4,
  },
  summaryLine: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  summaryMeta: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  summaryVerified: {
    ...typography.caption,
    color: colors.emerald,
    fontWeight: "600",
    marginTop: 2,
  },
  consequenceBox: {
    gap: 4,
  },
  consequenceHeading: {
    ...typography.bodyMedium,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  consequenceBody: {
    ...typography.body,
    color: colors.textSecondary,
  },
  errorBox: {
    backgroundColor: colors.redBg,
    borderColor: colors.redBorder,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  errorText: {
    ...typography.caption,
    color: colors.red,
  },
  actions: {
    gap: spacing.xs,
  },
  primaryBtn: {
    minHeight: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
  },
  disabledBtn: {
    opacity: 0.55,
  },
  primaryBtnText: {
    ...typography.bodyMedium,
    color: colors.textOnPrimary,
    fontWeight: "700",
  },
  secondaryBtn: {
    minHeight: touchTarget.minHeight,
    borderRadius: radius.pill,
    backgroundColor: colors.tray,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.8,
  },
});
