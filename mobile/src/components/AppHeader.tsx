import { BrandMark } from "./BrandMark";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { orderNeedsPaymentReview } from "../domain/guards";
import { useI18n } from "../i18n/context";
import { usePreviewStore } from "../preview/PreviewDataStore";
import { useSession } from "../state/sessionContext";
import { colors, spacing, typography } from "../theme/tokens";
import { AppIcon } from "./AppIcon";

interface AppHeaderProps {
  titleOverride?: string;
  rightAction?: React.ReactNode;
}

export function AppHeader({ titleOverride, rightAction }: AppHeaderProps) {
  const router = useRouter();
  const { businessName, mode } = useSession();
  const { t, isRtl, copy } = useI18n();
  const preview = usePreviewStore();

  const isPreview = mode === "preview";
  const hasAttention =
    isPreview && preview.orders.some(orderNeedsPaymentReview);

  return (
    <View style={[styles.row, isRtl && styles.rowRtl]}>
      <View style={styles.titleStack}>
        <View style={[styles.eyebrowRow, isRtl && styles.rowRtl]}>
          <BrandMark size={20} />
          <Text style={styles.storeEyebrow} numberOfLines={1}>
            {businessName}
          </Text>
          <Text style={styles.dotSep}>·</Text>
          <Text style={styles.modeMicro}>{isPreview ? "Preview" : "Live"}</Text>
        </View>
        <Text
          style={[styles.pageTitle, isRtl && styles.textRtl]}
          numberOfLines={1}
        >
          {titleOverride ?? t.tabToday}
        </Text>
      </View>

      <View style={[styles.rightCluster, isRtl && styles.rowRtl]}>
        {rightAction ?? (
          <>
            <Pressable
              onPress={() => router.push("/order/new")}
              accessibilityRole="button"
              accessibilityLabel={copy("New order")}
              style={({ hovered, pressed }) => [
                styles.iconCircle,
                hovered && styles.iconCircleHover,
                pressed && styles.pressed,
              ]}
            >
              <AppIcon
                name="plus"
                size={18}
                color={colors.textPrimary}
                strokeWidth={2.1}
              />
            </Pressable>

            <Pressable
              onPress={() => router.push("/more/activity")}
              accessibilityRole="button"
              accessibilityLabel={copy("Open activity and audit log")}
              style={({ hovered, pressed }) => [
                styles.iconCircle,
                hovered && styles.iconCircleHover,
                pressed && styles.pressed,
              ]}
            >
              <AppIcon
                name="bell"
                size={17}
                color={colors.textPrimary}
                strokeWidth={1.95}
              />
              {hasAttention ? <View style={styles.alertDot} /> : null}
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.screen,
    paddingTop: 8,
    paddingBottom: 8,
    backgroundColor: "transparent",
  },
  rowRtl: {
    flexDirection: "row-reverse",
  },
  textRtl: {
    textAlign: "right",
  },
  titleStack: {
    flex: 1,
    gap: 2,
    paddingRight: spacing.xs,
  },
  eyebrowRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#10B981",
  },
  storeEyebrow: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "600",
    color: colors.textSecondary,
    flexShrink: 1,
  },
  dotSep: {
    fontSize: 11,
    lineHeight: 16,
    color: colors.textMuted,
  },
  modeMicro: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "600",
    color: colors.emerald,
  },
  pageTitle: {
    ...typography.heroTitle,
    fontSize: 19,
    lineHeight: 26,
    letterSpacing: -0.4,
    color: colors.textPrimary,
  },
  rightCluster: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: "#E7E9F0",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  iconCircleHover: {
    backgroundColor: "#F1F3F7",
  },
  alertDot: {
    position: "absolute",
    top: 8,
    right: 9,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#D97706",
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  pressed: {
    opacity: 0.74,
  },
});
