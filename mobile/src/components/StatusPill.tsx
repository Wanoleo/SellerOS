import React from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  radius,
  SemanticTone,
  spacing,
  toneStyles,
  typography,
} from "../theme/tokens";
import { AppIcon, AppIconName } from "./AppIcon";

export interface StatusPillProps {
  label: string;
  tone: SemanticTone;
  icon?: AppIconName;
  accessibilityLabel?: string;
}

const DEFAULT_ICONS: Record<SemanticTone, AppIconName> = {
  emerald: "check-circle",
  amber: "alert-circle",
  red: "alert-triangle",
  indigo: "sparkles",
  neutral: "circle-dot",
};

export function StatusPill({
  label,
  tone,
  icon,
  accessibilityLabel,
}: StatusPillProps) {
  const palette = toneStyles[tone];
  const resolvedIcon = icon ?? DEFAULT_ICONS[tone];

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel ?? label}
      style={[
        styles.pill,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
        },
      ]}
    >
      <AppIcon
        name={resolvedIcon}
        size={13}
        color={palette.text}
        strokeWidth={2.1}
      />
      <Text style={[styles.label, { color: palette.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xxs + 1,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignSelf: "flex-start",
  },
  label: {
    ...typography.caption,
    fontWeight: "600",
  },
});
