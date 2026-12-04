import { TranslatedText } from "./TranslatedText";
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import type { ClaimReviewRequest, OrderView, PaymentClaim } from "../api/types";
import { useSession } from "../state/sessionContext";
import { colors, radius, spacing, typography } from "../theme/tokens";

export function OwnerClaimReview({
  claim,
  order,
}: {
  claim: PaymentClaim;
  order: OrderView;
}) {
  const { apiClient, sellerId, isOffline } = useSession();
  const cache = useQueryClient();
  const [reference, setReference] = useState("");
  const [amount, setAmount] = useState(
    `${Math.trunc(claim.amount_paisa / 100)}.${String(claim.amount_paisa % 100).padStart(2, "0")}`,
  );
  const [timestamp, setTimestamp] = useState(claim.ts);
  const [last4, setLast4] = useState(claim.sender_last4 ?? "");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<ClaimReviewRequest | null>(null);
  async function submit() {
    if (busy || isOffline || !confirmed || claim.version == null) return;
    setMessage("");
    let payload = pending;
    if (!payload) {
      if (
        !reference.trim() ||
        !/^\d+(\.\d{1,2})?$/.test(amount) ||
        !reason.trim() ||
        reason.trim().length > 1000 ||
        !/(Z|[+-]\d{2}:\d{2})$/i.test(timestamp) ||
        !Number.isFinite(Date.parse(timestamp)) ||
        (last4 && !/^\d{4}$/.test(last4))
      ) {
        setMessage(
          "Enter the receipt reference, a PKR amount, a timestamp with timezone, a review reason, and four sender digits if supplied.",
        );
        return;
      }
      const [whole, decimals = ""] = amount.split(".");
      const paisa = Number(whole) * 100 + Number(decimals.padEnd(2, "0"));
      if (!Number.isSafeInteger(paisa) || paisa <= 0) {
        setMessage("Enter a valid positive amount.");
        return;
      }
      payload = {
        expected_version: claim.version,
        expected_order_version: order.version,
        reference: reference.trim(),
        amount_paisa: paisa,
        timestamp,
        sender_last4: last4 || null,
        reason: reason.trim(),
        confirmed: true,
      };
    }
    setBusy(true);
    try {
      await apiClient.reviewClaim(claim.id, payload);
      setPending(null);
      setConfirmed(false);
      setMessage(
        "Reviewed claim recorded. Merchant matching runs separately; dispatch still needs seller approval.",
      );
      await cache.invalidateQueries({ queryKey: ["seller", sellerId] });
    } catch (error) {
      const ambiguous =
        !(error instanceof ApiError) ||
        error.status === 0 ||
        error.status === 408 ||
        error.status === 429 ||
        error.status >= 500;
      setPending(ambiguous ? payload : null);
      setMessage(
        ambiguous
          ? "Outcome not confirmed. Retry submits the exact same review safely."
          : error instanceof Error
            ? error.message
            : "Review failed.",
      );
      if (error instanceof ApiError && error.isConflict)
        await cache.invalidateQueries({ queryKey: ["seller", sellerId] });
    } finally {
      setBusy(false);
    }
  }
  const locked = busy || Boolean(pending);
  return (
    <View style={styles.card}>
      <Text style={styles.title}>
        <TranslatedText text={"Owner review: confirm receipt fields"} />
      </Text>
      <Text style={styles.body}>
        <TranslatedText
          text={
            "This receipt needs human review. Check the original image and record corrections with a reason. A matching merchant record is still required."
          }
        />
      </Text>
      {(
        [
          ["Transaction reference", reference, setReference],
          ["Amount (PKR)", amount, setAmount],
          ["Timestamp (ISO, with timezone)", timestamp, setTimestamp],
          ["Sender last 4 (optional)", last4, setLast4],
          ["Review reason", reason, setReason],
        ] as const
      ).map(([label, value, change]) => (
        <View key={label} style={{ gap: 6 }}>
          <Text style={styles.label}>{label}</Text>
          <TextInput
            accessibilityLabel={label}
            style={styles.input}
            value={value}
            onChangeText={change}
            editable={!locked}
            autoCapitalize="none"
          />
        </View>
      ))}
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: confirmed }}
        onPress={() => !locked && setConfirmed(!confirmed)}
        style={styles.check}
      >
        <Text style={styles.body}>
          {confirmed ? "☑" : "☐"}{" "}
          <TranslatedText
            text={"I checked these fields against the original receipt."}
            leading
          />
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        disabled={!confirmed || isOffline || busy || claim.version == null}
        onPress={() => void submit()}
        style={[
          styles.button,
          (!confirmed || isOffline || busy) && { opacity: 0.45 },
        ]}
      >
        <Text style={styles.buttonText}>
          {busy
            ? "Recording review…"
            : pending
              ? "Retry same review"
              : "Record reviewed claim"}
        </Text>
      </Pressable>
      {!!message && (
        <Text accessibilityLiveRegion="polite" style={styles.body}>
          {message}
        </Text>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.amberBg,
    borderColor: colors.amberBorder,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: 14,
  },
  title: { ...typography.sectionTitle, color: colors.textPrimary },
  body: { ...typography.body, color: colors.textSecondary },
  label: { ...typography.caption, color: colors.textPrimary },
  input: {
    ...typography.body,
    minHeight: 48,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    backgroundColor: colors.surface,
    color: colors.textPrimary,
  },
  check: { minHeight: 44, justifyContent: "center" },
  button: {
    minHeight: 48,
    padding: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
    justifyContent: "center",
    alignItems: "center",
  },
  buttonText: { ...typography.bodyMedium, color: colors.textOnPrimary },
});
