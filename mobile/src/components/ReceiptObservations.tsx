import { TranslatedText } from "./TranslatedText";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSession } from "../state/sessionContext";
import { useI18n } from "../i18n/context";
import type { SellerOsApiClient } from "../api/client";
import {
  colors,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../theme/tokens";

export function ReceiptObservations({
  evidenceIds,
}: {
  evidenceIds: string[];
}) {
  const { apiClient, mode, isOffline } = useSession();
  const { isRtl } = useI18n();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [activeId, setActiveId] = useState("");
  const [error, setError] = useState("");
  const [reviews, setReviews] =
    useState<
      Awaited<ReturnType<SellerOsApiClient["getReceiptObservations"]>>
    >();

  async function load(id: string) {
    if (busy || isOffline || mode !== "api") return;
    setBusy(true);
    setActiveId(id);
    setError("");
    setReviews(undefined);
    try {
      setReviews(await apiClient.getReceiptObservations(id));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Observations unavailable.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!evidenceIds.length) return null;

  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        style={[styles.headerBtn, isRtl && styles.rowRtl]}
      >
        <Text style={[styles.title, isRtl && styles.textRtl]}>
          {isRtl
            ? "اخذ شدہ بھیجنے اور وصول کرنے والے کی تفصیل"
            : "Extracted sender and receiver fields"}
        </Text>
        <Text style={styles.actionText}>
          {open ? (isRtl ? "چھپائیں" : "Hide") : isRtl ? "دیکھیں" : "Inspect"}
        </Text>
      </Pressable>

      {open && (
        <View style={styles.bodyWrap}>
          <Text style={[styles.sub, isRtl && styles.textRtl]}>
            {isRtl
              ? "یہ معلومات صرف مددگار مشاہدات ہیں اور ادائیگی کا ثبوت نہیں بن سکتیں۔ اصل رسید اور مرچنٹ ریکارڈ سے تصدیق کریں۔"
              : "Advisory receipt observations. These cannot prove payment. Values are decrypted only for authorized display."}
          </Text>

          <View style={[styles.btnRow, isRtl && styles.rowRtl]}>
            {[...new Set(evidenceIds)].map((id) => (
              <Pressable
                key={id}
                accessibilityRole="button"
                disabled={busy || isOffline || mode !== "api"}
                onPress={() => void load(id)}
                style={[
                  styles.secondaryBtn,
                  (busy || isOffline || mode !== "api") && styles.disabled,
                ]}
              >
                <Text style={styles.secondaryBtnText}>
                  {isRtl
                    ? `رسید چیک کریں ${id.slice(0, 12)}`
                    : `Review receipt ${id.slice(0, 12)}`}
                </Text>
              </Pressable>
            ))}
          </View>

          {busy ? <ActivityIndicator color={colors.ink} /> : null}

          {reviews?.length === 0 && (
            <Text style={[styles.sub, isRtl && styles.textRtl]}>
              {isRtl
                ? "اس رسید کے لیے کوئی اضافی مشاہدات درج نہیں ہوئے۔"
                : "No extended observations were recorded for this receipt."}
            </Text>
          )}

          {reviews?.map((review) => (
            <View key={review.submission_id} style={styles.reviewBox}>
              {Object.entries(review.fields)
                .filter(
                  ([key, value]) => key !== "confidence_bps" && value != null,
                )
                .map(([key, value]) => {
                  const bps = review.fields.confidence_bps[key] ?? 0;
                  const pct = Math.round(bps / 100);
                  const lowConfidence = bps < 8500;
                  return (
                    <View key={key} style={styles.fieldRow}>
                      <Text
                        selectable
                        style={[styles.fieldText, isRtl && styles.textRtl]}
                      >
                        {key.replaceAll("_", " ")}: {String(value)}{" "}
                        <TranslatedText text={"· confidence"} leading /> {pct}%
                        ({bps} / 10000)
                      </Text>
                      {lowConfidence ? (
                        <View style={styles.lowBadge}>
                          <Text style={styles.lowBadgeText}>
                            {isRtl
                              ? "کم اعتماد — اصل رسید سے ملائیں"
                              : "Low confidence — verify against receipt"}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  );
                })}
            </View>
          ))}

          {!!error && (
            <View style={styles.errorWrap}>
              <Text
                accessibilityRole="alert"
                style={[styles.errorText, isRtl && styles.textRtl]}
              >
                {error}
              </Text>
              {activeId ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void load(activeId)}
                  style={styles.secondaryBtn}
                >
                  <Text style={styles.secondaryBtnText}>
                    {isRtl ? "دوبارہ کوشش کریں" : "Retry"}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.tray,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  headerBtn: {
    minHeight: touchTarget.minHeight,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.xs,
  },
  rowRtl: {
    flexDirection: "row-reverse",
  },
  textRtl: {
    textAlign: "right",
  },
  title: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.textPrimary,
    flex: 1,
  },
  actionText: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.accentBlue,
  },
  bodyWrap: {
    gap: spacing.xs + 2,
    paddingBottom: 6,
  },
  sub: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  btnRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  secondaryBtn: {
    minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: {
    ...typography.caption,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  reviewBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    gap: 8,
  },
  fieldRow: {
    gap: 4,
  },
  fieldText: {
    ...typography.caption,
    color: colors.textPrimary,
  },
  lowBadge: {
    alignSelf: "flex-start",
    backgroundColor: colors.amberBg,
    borderColor: colors.amberBorder,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  lowBadgeText: {
    ...typography.micro,
    color: colors.amber,
    fontWeight: "700",
  },
  errorWrap: {
    gap: 6,
  },
  errorText: {
    ...typography.caption,
    color: colors.red,
  },
  disabled: {
    opacity: 0.45,
  },
});
