import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSession } from "../state/sessionContext";
import { useI18n } from "../i18n/context";
import { SpeakButton } from "./SpeakButton";
import { colors, spacing, typography } from "../theme/tokens";
import { AppIcon } from "./AppIcon";

export function DailyBrief() {
  const { apiClient, mode, isOffline } = useSession();
  const { isRtl } = useI18n();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function load() {
    setBusy(true);
    setError("");
    setText("");
    try {
      const answer = await apiClient.askCopilot({
        question: "today summary",
        language: isRtl ? "ur" : "en",
      });
      setText(answer.answer);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Summary unavailable.");
    } finally {
      setBusy(false);
    }
  }
  const disabled = busy || isOffline || mode === "preview";
  return (
    <View style={styles.card}>
      <View style={[styles.header, isRtl && styles.rtl]}>
        <View style={styles.icon}>
          <AppIcon name="bar-chart" size={20} color={colors.ink} />
        </View>
        <View style={styles.heading}>
          <Text style={[styles.title, isRtl && styles.rtlText]}>
            {isRtl ? "آج کا خلاصہ" : "Daily brief"}
          </Text>
          <Text style={[styles.hint, isRtl && styles.rtlText]}>
            {isRtl ? "خلاصہ پڑھیں یا سنیں" : "Read or listen to your summary"}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled, busy }}
          disabled={disabled}
          onPress={() => void load()}
          style={({ pressed }) => [
            styles.button,
            disabled && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.buttonLabel}>
            {busy
              ? isRtl ? "لوڈ ہو رہا ہے…" : "Loading…"
              : isRtl ? "خلاصہ دیکھیں" : "Load summary"}
          </Text>
        </Pressable>
      </View>
      {!!text && (
        <View style={styles.result}>
          <Text style={[styles.body, isRtl && styles.rtlText]}>{text}</Text>
          <SpeakButton text={text} />
        </View>
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={styles.hint}>{error}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    padding: spacing.sm,
    borderRadius: 18,
    gap: spacing.sm,
  },
  header: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: spacing.xs },
  rtl: { flexDirection: "row-reverse" },
  rtlText: { writingDirection: "rtl", textAlign: "right" },
  icon: {
    width: 36, height: 36, borderRadius: 12,
    backgroundColor: colors.tray, alignItems: "center", justifyContent: "center",
  },
  heading: { flex: 1, minWidth: 120, gap: 2 },
  title: { ...typography.cardTitle, color: colors.textPrimary },
  hint: { ...typography.caption, color: colors.textSecondary },
  button: {
    minHeight: 44, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs,
    alignItems: "center", justifyContent: "center", borderRadius: 12,
    backgroundColor: colors.ink,
  },
  buttonLabel: { ...typography.caption, fontWeight: "700", color: colors.textOnPrimary },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
  body: { ...typography.body, color: colors.textPrimary },
  result: { gap: spacing.xs },
});
