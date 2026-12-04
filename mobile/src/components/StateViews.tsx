import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useI18n } from "../i18n/context";
import {
  colors,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../theme/tokens";
import { AppIcon, AppIconName } from "./AppIcon";

export function ModeAndStatusBanners({
  isOffline,
  isStale,
}: {
  isPreview?: boolean;
  isOffline: boolean;
  isStale?: boolean;
}) {
  const { t, isRtl } = useI18n();

  if (!isOffline && !isStale) {
    return null;
  }

  return (
    <View style={styles.bannerStack}>
      {isOffline ? (
        <View
          accessibilityRole="alert"
          style={[styles.banner, styles.bannerAmber, isRtl && styles.rowRtl]}
        >
          <AppIcon name="wifi-off" size={15} color={colors.amber} />
          <Text style={[styles.bannerText, { color: colors.amber }]}>
            {t.offlineBanner}
          </Text>
        </View>
      ) : null}

      {isStale ? (
        <View
          accessibilityRole="text"
          style={[styles.banner, styles.bannerNeutral, isRtl && styles.rowRtl]}
        >
          <AppIcon name="clock" size={14} color={colors.textSecondary} />
          <Text style={[styles.bannerText, { color: colors.textSecondary }]}>
            {t.staleBanner}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export function ErrorCard({
  message,
  requestId,
  onRetry,
}: {
  message: string;
  requestId?: string | null;
  onRetry?: () => void;
}) {
  const { t } = useI18n();
  return (
    <View accessibilityRole="alert" style={styles.errorCard}>
      <View style={styles.errorHeader}>
        <AppIcon name="alert-circle" size={17} color={colors.red} />
        <Text style={styles.errorTitle}>{message}</Text>
      </View>
      {requestId ? (
        <Text style={styles.requestId}>
          {t.requestIdLabel}: {requestId}
        </Text>
      ) : null}
      {onRetry ? (
        <Pressable
          onPress={onRetry}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.retryButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.retryText}>{t.retry}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function EmptyCard({
  icon = "package",
  message,
}: {
  icon?: AppIconName;
  message: string;
}) {
  return (
    <View style={styles.emptyCard}>
      <View style={styles.emptyIconCircle}>
        <AppIcon name={icon} size={20} color={colors.textSecondary} />
      </View>
      <Text style={styles.emptyText}>{message}</Text>
    </View>
  );
}

export function SkeletonBlock({ height = 76 }: { height?: number }) {
  const { copy } = useI18n();

  return (
    <View
      style={[styles.skeleton, { height }]}
      accessibilityLabel={copy("Loading content")}
    />
  );
}

const styles = StyleSheet.create({
  bannerStack: {
    gap: spacing.xs,
  },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  rowRtl: {
    flexDirection: "row-reverse",
  },
  bannerNeutral: {
    backgroundColor: colors.tray,
    borderColor: colors.border,
  },
  bannerAmber: {
    backgroundColor: colors.amberBg,
    borderColor: colors.amberBorder,
  },
  bannerText: {
    ...typography.caption,
    flex: 1,
  },
  errorCard: {
    backgroundColor: colors.redBg,
    borderColor: colors.redBorder,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.xs,
  },
  errorHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  errorTitle: {
    ...typography.bodyMedium,
    color: colors.red,
    flex: 1,
  },
  requestId: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  retryButton: {
    alignSelf: "flex-start",
    minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
    justifyContent: "center",
    marginTop: 2,
  },
  retryText: {
    ...typography.caption,
    color: colors.textOnPrimary,
    fontWeight: "600",
  },
  emptyCard: {
    backgroundColor: colors.tray,
    borderRadius: radius.lg,
    padding: spacing.lg,
    alignItems: "center",
    gap: spacing.xs,
  },
  emptyIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyText: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: "center",
  },
  skeleton: {
    backgroundColor: colors.tray,
    borderRadius: radius.lg,
  },
  pressed: {
    opacity: 0.75,
  },
});
