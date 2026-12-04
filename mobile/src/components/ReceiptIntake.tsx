import { useI18n } from "../i18n/context";
import { TranslatedText } from "./TranslatedText";
import React, { useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ApiError } from "../api/client";
import type { OrderView } from "../api/types";
import { useSession } from "../state/sessionContext";
import { colors, typography } from "../theme/tokens";
import { AIAdvisory } from "./AIAdvisory";

export function ReceiptIntake({ order }: { order: OrderView }) {
  const { copy } = useI18n();

  const { apiClient, isOffline } = useSession();
  const pendingUpload = useRef<{
    bytes: ArrayBuffer;
    type: "image/png" | "image/jpeg" | "image/webp";
    id: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [evidenceId, setEvidenceId] = useState<string | null>(null);
  const [receiptText, setReceiptText] = useState("");
  const [textPreview, setTextPreview] = useState("");
  async function upload() {
    if (busy || isOffline) return;
    setBusy(true);
    setMessage("");
    try {
      let id = evidenceId;
      if (!id) {
        if (!pendingUpload.current) {
          const selection = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ["images"],
            quality: 1,
          });
          if (selection.canceled || !selection.assets[0]) return;
          const asset = selection.assets[0];
          const type = asset.mimeType ?? "";
          if (!["image/png", "image/jpeg", "image/webp"].includes(type))
            throw new Error("Choose a PNG, JPEG or WebP image.");
          const blob = await (await fetch(asset.uri)).blob();
          if (blob.size > 1_048_576)
            throw new Error("Choose an image no larger than one MiB.");
          pendingUpload.current = {
            bytes: await blob.arrayBuffer(),
            type: type as "image/png" | "image/jpeg" | "image/webp",
            id: `receipt-upload:${Date.now()}`,
          };
        }
        const upload = pendingUpload.current;
        const evidence = await apiClient.uploadEvidence(
          upload.bytes,
          upload.type,
          upload.id,
        );
        pendingUpload.current = null;
        id = evidence.id;
        setEvidenceId(id);
      }
      await apiClient.submitReceipt(order.id, order.version, id);
      setMessage(
        "Receipt extraction queued. Open More → Background tasks for progress. Merchant matching remains a separate check.",
      );
      setEvidenceId(null);
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.status > 0 &&
        error.status < 500 &&
        ![408, 429].includes(error.status)
      ) {
        pendingUpload.current = null;
        setEvidenceId(null);
      }
      setMessage(
        error instanceof Error ? error.message : "Receipt submission failed.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <View
      style={{
        padding: 18,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: colors.border,
        gap: 12,
        backgroundColor: colors.surface,
      }}
    >
      <Text style={{ ...typography.sectionTitle, color: colors.textPrimary }}>
        <TranslatedText text={"Upload a receipt"} />
      </Text>
      <Text style={{ ...typography.body, color: colors.textSecondary }}>
        <TranslatedText
          text={
            "Extraction records a customer claim. Screenshots alone never verify payment."
          }
        />
      </Text>
      <Pressable
        accessibilityRole="button"
        disabled={busy || isOffline}
        onPress={() => void upload()}
        style={{
          minHeight: 48,
          justifyContent: "center",
          alignItems: "center",
          padding: 12,
          borderRadius: 24,
          backgroundColor: colors.ink,
          opacity: busy || isOffline ? 0.5 : 1,
        }}
      >
        <Text style={{ ...typography.bodyMedium, color: colors.textOnPrimary }}>
          {busy
            ? "Submitting…"
            : evidenceId
              ? "Retry receipt submission"
              : "Choose receipt image"}
        </Text>
      </Pressable>
      {!!message && (
        <Text
          accessibilityLiveRegion="polite"
          style={{ ...typography.body, color: colors.textSecondary }}
        >
          {message}
        </Text>
      )}
      <Text style={{ color: colors.textPrimary }}>
        <TranslatedText text={"Customer receipt text preview"} />
      </Text>
      <TextInput
        accessibilityLabel={copy("Customer receipt text")}
        multiline
        maxLength={3000}
        value={receiptText}
        onChangeText={setReceiptText}
        style={{
          minHeight: 80,
          color: colors.textPrimary,
          borderWidth: 1,
          borderColor: colors.border,
          padding: 12,
        }}
      />
      <AIAdvisory
        task="receipt_text"
        text={receiptText}
        onResult={(value) => {
          if ("merchant_record" in value && value.merchant_record === false) {
            const amount = BigInt(value.amount_paisa);
            setTextPreview(
              `Reference: ${value.reference}\nPKR ${amount / 100n}.${(amount % 100n).toString().padStart(2, "0")}\nTime: ${value.timestamp}\nPreview only. Review against the uploaded receipt and merchant records; no payment or claim has been approved.`,
            );
          }
        }}
      />
      {!!textPreview && (
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: colors.textPrimary }}
        >
          {textPreview}
        </Text>
      )}
    </View>
  );
}
