import { TranslatedText } from "../../src/components/TranslatedText";
import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSession } from "../../src/state/sessionContext";
import { colors, typography } from "../../src/theme/tokens";
import { ErrorCard } from "../../src/components/StateViews";
export default function NewConversationScreen() {
  const router = useRouter();
  const { mode, sellerId, apiClient, isOffline } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const customers = useQuery({
    queryKey: ["seller", sellerId, "directory", "customers"],
    queryFn: () => apiClient.listCustomers({ limit: 100 }),
    enabled: mode === "api" && !isOffline,
  });
  async function start(id: string) {
    if (busy || isOffline) return;
    setBusy(true);
    setError("");
    try {
      const conv = await apiClient.createConversation(id);
      router.replace(`/chat/${encodeURIComponent(conv.id)}`);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not start conversation.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.back()}
          style={{ minHeight: 44 }}
        >
          <Text style={typography.bodyMedium}>
            <TranslatedText text={"← Back"} />
          </Text>
        </Pressable>
        <Text style={{ ...typography.heroTitle, color: colors.textPrimary }}>
          <TranslatedText text={"New conversation"} />
        </Text>
        <Text style={{ ...typography.body, color: colors.textSecondary }}>
          <TranslatedText
            text={
              "Choose a saved customer. This creates a simulated channel; no WhatsApp message is sent."
            }
          />
        </Text>
        {error && <ErrorCard message={error} />}
        {customers.error && (
          <ErrorCard
            message="Could not load customers."
            onRetry={() => void customers.refetch()}
          />
        )}
        {mode === "preview" ? (
          <Text style={typography.body}>
            <TranslatedText
              text={"Open a sample conversation from Inbox in Preview mode."}
            />
          </Text>
        ) : customers.isLoading ? (
          <Text style={typography.body}>
            <TranslatedText text={"Loading customers…"} />
          </Text>
        ) : (
          <View style={{ gap: 10 }}>
            {(customers.data ?? []).map((c) => (
              <Pressable
                key={c.id}
                accessibilityRole="button"
                disabled={busy || isOffline}
                onPress={() => void start(c.id)}
                style={{
                  minHeight: 56,
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 12,
                  padding: 16,
                }}
              >
                <Text
                  style={{
                    ...typography.bodyMedium,
                    color: colors.textPrimary,
                  }}
                >
                  {c.name || `Customer ${c.id.slice(0, 8)}`}
                </Text>
              </Pressable>
            ))}
            {!customers.data?.length && (
              <Text style={typography.body}>
                <TranslatedText
                  text={"Save a customer in More → Customers first."}
                />
              </Text>
            )}
          </View>
        )}
        <Text style={{ ...typography.caption, color: colors.textSecondary }}>
          <TranslatedText text={"Up to 100 customers shown."} />
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
