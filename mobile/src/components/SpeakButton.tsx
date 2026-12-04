import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import * as Speech from "expo-speech";
import { useI18n } from "../i18n/context";
import { colors, spacing } from "../theme/tokens";

export function SpeakButton({ text }: { text: string }) {
  const { isRtl } = useI18n();
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState("");
  useEffect(
    () => () => {
      void Speech.stop();
    },
    [text],
  );
  async function speak() {
    if (speaking) {
      await Speech.stop();
      setSpeaking(false);
      return;
    }
    const language = isRtl ? "ur-PK" : "en-PK";
    try {
      const voices = await Speech.getAvailableVoicesAsync();
      const voice = voices.find((item) =>
        item.language.startsWith(language.slice(0, 2)),
      );
      if (isRtl && !voice) {
        setError("Install an Urdu voice in device speech settings.");
        return;
      }
      setError("");
      setSpeaking(true);
      Speech.speak(text.slice(0, 4000), {
        language,
        voice: voice?.identifier,
        onDone: () => setSpeaking(false),
        onStopped: () => setSpeaking(false),
        onError: () => {
          setSpeaking(false);
          setError("Speech unavailable on this device.");
        },
      });
    } catch {
      setSpeaking(false);
      setError("Speech unavailable on this device.");
    }
  }
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        onPress={() => void speak()}
        style={{
          padding: spacing.md,
          minHeight: 44,
          backgroundColor: colors.surface,
          borderRadius: 12,
        }}
      >
        <Text style={{ color: colors.textPrimary }}>
          {speaking ? "Stop reading" : "Read aloud"}
        </Text>
      </Pressable>
      {error ? (
        <Text accessibilityRole="alert" style={{ color: colors.textSecondary }}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}
