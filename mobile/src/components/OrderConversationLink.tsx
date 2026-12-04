import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { OrderView } from "../api/types";
import { useSession } from "../state/sessionContext";
import { useI18n } from "../i18n/context";
import { colors, spacing, touchTarget } from "../theme/tokens";

export function OrderConversationLink({
  order,
  linked,
}: {
  order: OrderView;
  linked: () => void;
}) {
  const { apiClient, sellerId, mode, isOffline } = useSession();
  const { isRtl } = useI18n();
  const [cid, setCid] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const chats = useQuery({
    queryKey: ["seller", sellerId, "link-order-chats", order.id],
    queryFn: () => apiClient.listConversations({ limit: 50 }),
    enabled: mode !== "preview" && !isOffline,
  });
  const save = useMutation({
    mutationFn: async () => {
      if (!confirmed || !cid || mode === "preview" || isOffline)
        throw new Error("Confirmation required");
      return apiClient.linkOrderConversation(order.id, order.version, cid);
    },
    onSuccess: linked,
  });
  const matching = (chats.data?.items ?? []).filter(
    (chat) => chat.customer_id === order.customer_id,
  );
  if (mode === "preview") return null;
  return (
    <View style={{ gap: spacing.sm, paddingVertical: spacing.sm }}>
      <Text style={{ color: colors.textPrimary }}>
        {isRtl ? "موجودہ گفتگو منسلک کریں" : "Link an existing conversation"}
      </Text>
      <Text style={{ color: colors.textSecondary }}>
        {isRtl
          ? "صرف اسی خریدار کی حقیقی گفتگو۔ ادائیگی اور منظوری نہیں بدلتی۔"
          : "Only a real conversation with this customer. Payment and approval stay unchanged."}
      </Text>
      {matching.map((chat) => (
        <Pressable
          key={chat.id}
          accessibilityRole="radio"
          accessibilityState={{ checked: cid === chat.id }}
          disabled={save.isPending || save.isSuccess}
          onPress={() => {
            setCid(chat.id);
            setConfirmed(false);
          }}
          style={{ minHeight: touchTarget.minHeight, justifyContent: "center" }}
        >
          <Text style={{ color: colors.textPrimary }}>
            {cid === chat.id ? "✓ " : ""}
            {chat.id}
          </Text>
        </Pressable>
      ))}
      {!chats.isLoading && !chats.isError && !matching.length && (
        <Text style={{ color: colors.textSecondary }}>
          {isRtl
            ? "اس صفحے پر کوئی متعلقہ گفتگو نہیں۔"
            : "No matching conversation on the loaded page."}
        </Text>
      )}
      {!!chats.data?.next_cursor && (
        <Text style={{ color: colors.textSecondary }}>
          {isRtl
            ? "مزید ریکارڈ کے لیے گفتگو کا صفحہ کھولیں۔"
            : "More records exist; open Conversations to locate the relevant record."}
        </Text>
      )}
      {chats.isError && (
        <Pressable
          accessibilityRole="button"
          onPress={() => void chats.refetch()}
          style={{ minHeight: 44 }}
        >
          <Text>
            {isRtl ? "گفتگو دوبارہ حاصل کریں" : "Retry conversations"}
          </Text>
        </Pressable>
      )}
      {!!cid && (
        <>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: confirmed }}
            disabled={save.isPending || save.isSuccess}
            onPress={() => setConfirmed(!confirmed)}
            style={{
              minHeight: touchTarget.minHeight,
              justifyContent: "center",
            }}
          >
            <Text style={{ color: colors.textPrimary }}>
              {confirmed ? "✓ " : ""}
              {isRtl
                ? "میں تصدیق کرتا ہوں کہ گفتگو اس آرڈر سے متعلق ہے۔"
                : "I confirm this conversation belongs with this order."}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={
              !confirmed || save.isPending || save.isSuccess || isOffline
            }
            onPress={() => save.mutate()}
            style={{
              minHeight: touchTarget.minHeight,
              justifyContent: "center",
            }}
          >
            <Text style={{ color: colors.textPrimary }}>
              {isRtl ? "گفتگو منسلک کریں" : "Link conversation"}
            </Text>
          </Pressable>
        </>
      )}
      {save.isSuccess && (
        <Text accessibilityRole="alert">
          {isRtl ? "گفتگو منسلک ہو گئی۔" : "Conversation linked."}
        </Text>
      )}
      {save.isError && (
        <Text accessibilityRole="alert" style={{ color: colors.red }}>
          {save.error instanceof Error ? save.error.message : "Link failed"}
        </Text>
      )}
    </View>
  );
}
