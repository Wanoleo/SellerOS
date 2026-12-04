import React, { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type {
  AdvisoryAccepted,
  AdvisoryResult,
} from "../../../web/src/lib/contracts";
import { useSession } from "../state/sessionContext";
import { useI18n } from "../i18n/context";
import { colors, spacing, touchTarget } from "../theme/tokens";

type Value = NonNullable<AdvisoryResult["result"]>;
function AdvisoryContent({
  task,
  text = "Explain computed restock recommendations",
  language,
  onResult,
  productNames,
}: {
  task: "merchant_text" | "receipt_text" | "copilot" | "restock";
  text?: string;
  language?: "en" | "ur" | "roman_ur";
  onResult?: (value: Value) => void;
  productNames?: Record<string, string>;
}) {
  const { apiClient, mode, isOffline } = useSession();
  const { isRtl } = useI18n();
  const [accepted, setAccepted] = useState<AdvisoryAccepted | null>(null);
  const [result, setResult] = useState<Value | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  async function action() {
    if (busy || isOffline || mode === "preview") return;
    setBusy(true);
    setError("");
    try {
      if (!accepted) {
        const value = await apiClient.requestAdvisory(
          task,
          text,
          language ?? (isRtl ? "ur" : "en"),
        );
        if (live.current) {
          setAccepted(value);
          setResult(null);
        }
      } else {
        const value = await apiClient.getAdvisory(accepted.advisory_id);
        if (!live.current) return;
        if (!value.ready || !value.result) {
          const job = await apiClient.getJob(accepted.run_id);
          if (["failed", "cancelled", "waiting_human"].includes(job.status))
            throw new Error(
              isRtl
                ? "کام کو انسانی جائزے کی ضرورت ہے۔"
                : "AI work needs review. Check background tasks; the deterministic form remains available.",
            );
          throw new Error(
            isRtl
              ? "کام جاری ہے؛ دوبارہ نتیجہ حاصل کریں۔"
              : "Still processing; load the result again shortly.",
          );
        }
        if (!live.current) return;
        if (value.task !== task) throw new Error("Unexpected advisory result.");
        setResult(value.result);
        onResult?.(value.result);
      }
    } catch (err) {
      if (live.current)
        setError(
          err instanceof Error ? err.message : "AI assistance unavailable.",
        );
    } finally {
      if (live.current) setBusy(false);
    }
  }
  return (
    <View style={{ gap: spacing.sm, paddingVertical: spacing.sm }}>
      <Pressable
        accessibilityRole="button"
        disabled={
          busy ||
          !!result ||
          isOffline ||
          mode === "preview" ||
          !text.trim() ||
          text.length > 3000
        }
        onPress={() => void action()}
        style={{
          minHeight: touchTarget.minHeight,
          padding: spacing.sm,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 12,
        }}
      >
        <Text style={{ color: colors.textPrimary }}>
          {busy
            ? isRtl
              ? "جاری ہے…"
              : "Working…"
            : accepted
              ? isRtl
                ? "نتیجہ حاصل کریں"
                : "Load AI result"
              : isRtl
                ? "مصنوعی ذہانت سے مدد لیں"
                : "Request AI assistance"}
        </Text>
      </Pressable>
      <Text style={{ color: colors.textSecondary }}>
        {isRtl
          ? "صرف مشورہ؛ درآمد اور ادائیگی کے فیصلے الگ ہیں۔"
          : "Advisory only. Review before importing. Order and payment decisions remain separate."}
      </Text>
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: colors.red }}>
          {error}
        </Text>
      )}
      {result && "explanation" in result && (
        <View>
          <Text style={{ color: colors.textPrimary }}>
            {result.explanation}
          </Text>
          {result.items.map((item, index) => (
            <Text key={index} style={{ color: colors.textSecondary }}>
              {productNames?.[String(item.product_id)] ??
                String(item.product_id)}
              : {isRtl ? "تجویز کردہ مقدار" : "recommended units"}{" "}
              {String(item.recommended_quantity)}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

export function AIAdvisory(props: Parameters<typeof AdvisoryContent>[0]) {
  const { sellerId } = useSession();
  return (
    <AdvisoryContent
      key={`${sellerId}:${props.task}:${props.text ?? ""}:${props.language ?? ""}`}
      {...props}
    />
  );
}
