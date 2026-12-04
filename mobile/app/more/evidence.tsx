import { useI18n } from "../../src/i18n/context";
import { TranslatedText } from "../../src/components/TranslatedText";
import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput } from "react-native";
import { useRouter } from "expo-router";
import type { GraphView } from "../../src/api/types";
import { useSession } from "../../src/state/sessionContext";
import { EvidenceMap } from "../../src/components/EvidenceMap";
import { colors } from "../../src/theme/tokens";
import { SafeAreaView } from "react-native-safe-area-context";

export default function EvidenceExplorer() {
  const { copy } = useI18n();

  const router = useRouter();
  const { apiClient, mode, isOffline } = useSession();
  const [reference, setReference] = useState("");
  const [graph, setGraph] = useState<GraphView>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function search() {
    if (busy || isOffline || mode !== "api" || !reference.trim()) return;
    setBusy(true);
    setGraph(undefined);
    setError("");
    try {
      setGraph(await apiClient.getGraph({ txnId: reference.trim() }));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Evidence unavailable.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.surface }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
        <Pressable
          accessibilityRole="button"
          style={{ minHeight: 44 }}
          onPress={() => router.back()}
        >
          <Text style={{ color: colors.textPrimary }}>
            <TranslatedText text={"Back"} />
          </Text>
        </Pressable>
        <Text
          style={{ color: colors.textPrimary, fontSize: 20, fontWeight: "700" }}
        >
          <TranslatedText text={"Evidence explorer"} />
        </Text>
        <Text style={{ color: colors.textSecondary }}>
          <TranslatedText
            text={
              "Search a transaction reference within this seller workspace. References are matched on the server; they do not verify payment."
            }
          />
        </Text>
        <TextInput
          accessibilityLabel={copy("Transaction reference")}
          value={reference}
          onChangeText={setReference}
          autoCapitalize="none"
          maxLength={128}
          style={{
            color: colors.textPrimary,
            minHeight: 44,
            borderWidth: 1,
            borderColor: colors.textMuted,
            padding: 12,
          }}
        />
        <Pressable
          accessibilityRole="button"
          disabled={busy || isOffline || mode !== "api"}
          onPress={() => void search()}
          style={{ minHeight: 44 }}
        >
          <Text style={{ color: colors.textPrimary }}>
            {busy ? "Searching." : "Find evidence"}
          </Text>
        </Pressable>
        {!!error && (
          <Text
            accessibilityRole="alert"
            style={{ color: colors.textSecondary }}
          >
            {error}
          </Text>
        )}
        {graph && <EvidenceMap graph={graph} />}
      </ScrollView>
    </SafeAreaView>
  );
}
