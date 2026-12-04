import { TranslatedText } from "../../src/components/TranslatedText";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiError } from "../../src/api/client";
import { CopilotAnswer } from "../../src/api/types";
import { VoiceIntake } from "../../src/components/VoiceIntake";
import { AIAdvisory } from "../../src/components/AIAdvisory";
import { AppIcon } from "../../src/components/AppIcon";
import { SpeakButton } from "../../src/components/SpeakButton";
import {
  ErrorCard,
  ModeAndStatusBanners,
} from "../../src/components/StateViews";
import { StatusPill } from "../../src/components/StatusPill";
import { orderNeedsPaymentReview } from "../../src/domain/guards";
import { useI18n } from "../../src/i18n/context";
import { usePreviewStore } from "../../src/preview/PreviewDataStore";
import { useSession } from "../../src/state/sessionContext";
import { buttonHoverLift, glassCardSubtle } from "../../src/theme/glass";
import {
  colors,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../../src/theme/tokens";
import { formatPkr } from "../../src/utils/money";

const QUICK_PROMPTS = [
  "Which orders need payment review?",
  "What is my fulfilled revenue today?",
  "Which products are low on stock?",
];

export default function CopilotScreen() {
  const [voiceOpen, setVoiceOpen] = useState(false);
  const router = useRouter();
  const { t, isRtl, copy } = useI18n();
  const { mode, isOffline, apiClient } = useSession();
  const preview = usePreviewStore();
  const isPreview = mode === "preview";

  const buildDeterministicPreviewAnswer = (q: string): CopilotAnswer => {
    const lower = q.toLowerCase();
    if (lower.includes("stock") || lower.includes("inventory")) {
      const low = preview.products.filter((p) => p.low_stock);
      return {
        mode: "deterministic_readonly",
        intent: "inventory_low_stock",
        answer:
          low.length > 0
            ? `${low.length} catalog item(s) are low on stock: ${low
                .map((p) => `${p.name} (${p.available_stock} available)`)
                .join(", ")}.`
            : "All catalog items are currently above their low-stock thresholds.",
        citations: low.map((p) => `products:${p.id}`),
        numbers: { low_stock_count: low.length },
      };
    }
    if (
      lower.includes("revenue") ||
      lower.includes("sales") ||
      lower.includes("fulfilled")
    ) {
      return {
        mode: "deterministic_readonly",
        intent: "fulfilled_revenue",
        answer: `Fulfilled sales total ${formatPkr(preview.metrics.fulfilled_revenue_paisa, { isolateLtr: false })} across ${preview.metrics.order_count} active orders (synthetic preview). Held orders (${formatPkr(preview.metrics.held_value_paisa, { isolateLtr: false })}) are excluded until verified and dispatched.`,
        citations: ["metrics:fulfilled_revenue_paisa", "orders:live-preview"],
        numbers: {
          fulfilled_revenue_paisa: preview.metrics.fulfilled_revenue_paisa,
          held_value_paisa: preview.metrics.held_value_paisa,
        },
      };
    }
    const heldOrders = preview.orders.filter(orderNeedsPaymentReview);
    return {
      mode: "deterministic_readonly",
      intent: "payment_holds_summary",
      answer:
        heldOrders.length > 0
          ? `${heldOrders.length} order(s) currently require payment review totaling ${formatPkr(preview.metrics.held_value_paisa, { isolateLtr: false })}: ${heldOrders
              .map(
                (o) =>
                  `#${o.id} (${formatPkr(o.total_paisa, { isolateLtr: false })} · ${o.payment_status})`,
              )
              .join(", ")}.`
          : "Zero orders are currently held for payment review.",
      citations: heldOrders.map((o) => `orders:${o.id}`),
      numbers: {
        held_count: heldOrders.length,
        held_value_paisa: preview.metrics.held_value_paisa,
      },
    };
  };

  const [question, setQuestion] = useState("");
  const [replyLanguage, setReplyLanguage] = useState<"en" | "ur" | "roman_ur">(
    isRtl ? "ur" : "en",
  );
  const [voiceConfidenceBps, setVoiceConfidenceBps] = useState<number | null>(
    null,
  );
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [history, setHistory] = useState<{ q: string; res: CopilotAnswer }[]>(
    () =>
      isPreview
        ? [
            {
              q: "Which orders need payment review?",
              res: buildDeterministicPreviewAnswer(
                "Which orders need payment review?",
              ),
            },
          ]
        : [],
  );
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const askMutation = useMutation({
    mutationFn: async (q: string) => {
      if (isPreview) {
        return { q, res: buildDeterministicPreviewAnswer(q) };
      }
      const res = await apiClient.askCopilot({
        question: q,
        language: replyLanguage,
      });
      return { q, res };
    },
    onSuccess: (entry) => {
      setErrMsg(null);
      setHistory((prev) => [entry, ...prev]);
    },
    onError: (err) => {
      setErrMsg(
        err instanceof ApiError ? err.message : "Copilot request failed.",
      );
    },
  });

  const submit = (text?: string) => {
    const q = (text ?? question).trim();
    if (!q || askMutation.isPending) return;
    if (!text) setQuestion("");
    setVoiceConfidenceBps(null);
    askMutation.mutate(q);
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={[styles.navBar, isRtl && styles.rowRtl]}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel={copy("Back")}
          style={styles.backBtn}
        >
          <AppIcon
            name={isRtl ? "arrow-right" : "arrow-left"}
            size={20}
            color={colors.textPrimary}
          />
        </Pressable>
        <Text style={styles.navTitle}>{t.moreCopilot}</Text>
        <View style={styles.backBtn} />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <ModeAndStatusBanners isOffline={isOffline} />
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: voiceOpen }}
            onPress={() => setVoiceOpen((value) => !value)}
            style={{ minHeight: 44, padding: 12 }}
          >
            <Text style={{ color: colors.textPrimary }}>
              {isRtl ? "آواز سے سوال کریں" : "Ask using a voice note"}
            </Text>
          </Pressable>
          {voiceOpen && (
            <VoiceIntake
              conversation=""
              accepted={() => undefined}
              questionReady={(text, confidenceBps) => {
                setQuestion(text);
                setVoiceConfidenceBps(confidenceBps ?? null);
                inputRef.current?.focus();
              }}
            />
          )}

          {voiceConfidenceBps !== null ? (
            <View
              accessibilityLiveRegion="polite"
              style={{
                backgroundColor:
                  voiceConfidenceBps < 9000 ? colors.amberBg : colors.emeraldBg,
                borderColor:
                  voiceConfidenceBps < 9000
                    ? colors.amberBorder
                    : colors.emeraldBorder,
                borderWidth: 1,
                borderRadius: radius.lg,
                padding: spacing.sm + 2,
              }}
            >
              <Text
                style={{
                  ...typography.caption,
                  color:
                    voiceConfidenceBps < 9000 ? colors.amber : colors.emerald,
                  fontWeight: "600",
                  textAlign: isRtl ? "right" : "left",
                }}
              >
                {voiceConfidenceBps < 9000
                  ? isRtl
                    ? `کم اعتماد ٹرانسکرپٹ (${Math.round(voiceConfidenceBps / 100)}%) — پوچھنے سے پہلے نیچے باکس میں سوال چیک اور درست کریں۔`
                    : `Low-confidence transcript (${Math.round(voiceConfidenceBps / 100)}%) — review and edit your question in the box below before tapping Ask.`
                  : isRtl
                    ? `وائس ٹرانسکرپٹ لوڈ ہو گیا (${Math.round(voiceConfidenceBps / 100)}%) — پوچھنے سے پہلے نیچے اپنا سوال چیک کریں۔`
                    : `Voice transcript loaded (${Math.round(voiceConfidenceBps / 100)}%) — review or edit your question below before tapping Ask.`}
              </Text>
            </View>
          ) : null}

          <View style={styles.heroCard}>
            <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
              <Text style={styles.heroCaption}>
                <TranslatedText text={"INV-1 & SEC-41 Enforced"} />
              </Text>
              <StatusPill
                label="Read-only"
                tone="emerald"
                icon="shield-check"
              />
            </View>
            <Text style={styles.heroTitle}>
              <TranslatedText text={"Deterministic Copilot"} />
            </Text>
            <Text style={styles.heroSub}>
              <TranslatedText
                text={
                  "Explains verified metrics and citations. Never sets payment status, alters orders, or computes unverified totals."
                }
              />
            </Text>
          </View>

          <View style={styles.chips}>
            {QUICK_PROMPTS.map((p) => (
              <Pressable
                key={p}
                onPress={() => submit(p)}
                disabled={isOffline || askMutation.isPending}
                accessibilityRole="button"
                style={({ hovered, pressed }) => [
                  styles.chip,
                  hovered && buttonHoverLift,
                  pressed && styles.pressed,
                ]}
              >
                <AppIcon name="sparkles" size={13} color={colors.ink} />
                <Text style={styles.chipText}>{p}</Text>
              </Pressable>
            ))}
          </View>

          {errMsg ? <ErrorCard message={errMsg} /> : null}

          {askMutation.isPending ? (
            <View style={[styles.outerTray, glassCardSubtle]}>
              <ActivityIndicator
                color={colors.ink}
                style={{ marginVertical: 12 }}
              />
            </View>
          ) : null}

          {history.map((item, idx) => (
            <View key={idx} style={[styles.outerTray, glassCardSubtle]}>
              <Text style={styles.questionHeader}>{item.q}</Text>
              <View style={styles.innerCard}>
                <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
                  <Text style={styles.intentTag}>{item.res.intent}</Text>
                  <StatusPill
                    label={item.res.mode}
                    tone="neutral"
                    icon="shield-check"
                  />
                </View>
                <Text style={styles.answerText}>{item.res.answer}</Text>
                <SpeakButton text={item.res.answer} />

                {item.res.citations.length > 0 ? (
                  <View style={styles.citations}>
                    <Text style={styles.citationTitle}>
                      <TranslatedText text={"Verified Sources"} />
                    </Text>
                    <View style={styles.citationPills}>
                      {item.res.citations.map((c) => (
                        <View key={c} style={styles.citationChip}>
                          <AppIcon
                            name="file-text"
                            size={11}
                            color={colors.ink}
                          />
                          <Text style={styles.citationItem}>{c}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}
              </View>
            </View>
          ))}
        </ScrollView>

        <View style={styles.composerOuter}>
          <View style={{ flexDirection: "row", gap: 12 }}>
            {(["en", "ur", "roman_ur"] as const).map((lang) => (
              <Pressable
                key={lang}
                accessibilityRole="radio"
                accessibilityState={{ checked: replyLanguage === lang }}
                onPress={() => setReplyLanguage(lang)}
                style={{
                  minHeight: touchTarget.minHeight,
                  justifyContent: "center",
                }}
              >
                <Text style={{ color: colors.textPrimary }}>
                  {lang === "ur"
                    ? "اردو"
                    : lang === "roman_ur"
                      ? "Roman Urdu"
                      : "English"}
                  {replyLanguage === lang ? " ✓" : ""}
                </Text>
              </Pressable>
            ))}
          </View>
          <AIAdvisory
            key={`${question}:${replyLanguage}`}
            task="copilot"
            text={question}
            language={replyLanguage}
            onResult={(value) => {
              if ("answer" in value)
                setHistory((previous) => [
                  ...previous,
                  { q: question, res: value },
                ]);
            }}
          />
          <View style={[styles.composerPill, isRtl && styles.rowRtl]}>
            <TextInput
              ref={inputRef}
              value={question}
              onChangeText={setQuestion}
              placeholder={
                isRtl
                  ? "ہولڈز، آمدنی یا اسٹاک کے بارے میں پوچھیں..."
                  : "Ask about holds, revenue, or stock..."
              }
              placeholderTextColor={colors.textMuted}
              style={[styles.input, isRtl && { textAlign: "right" }]}
              editable={!isOffline}
            />
            <Pressable
              onPress={() => submit()}
              disabled={
                isOffline ||
                question.trim().length === 0 ||
                askMutation.isPending
              }
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.sendCircle,
                (isOffline || question.trim().length === 0) && styles.disabled,
                pressed && styles.pressed,
              ]}
            >
              <AppIcon
                name="arrow-up"
                size={18}
                color={colors.textOnPrimary}
                strokeWidth={2.2}
              />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  rowRtl: { flexDirection: "row-reverse" },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  backBtn: {
    minWidth: touchTarget.minWidth,
    minHeight: touchTarget.minHeight,
    alignItems: "center",
    justifyContent: "center",
  },
  navTitle: { ...typography.screenTitle, color: colors.textPrimary },
  content: {
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.xl,
    gap: 12,
  },
  heroCard: {
    backgroundColor: colors.ink,
    borderRadius: radius.xl,
    padding: 20,
    gap: 6,
  },
  heroCaption: { ...typography.caption, color: colors.textOnDarkMuted },
  heroTitle: { ...typography.heroTitle, color: colors.textOnPrimary },
  heroSub: {
    ...typography.caption,
    color: colors.textOnDarkMuted,
    lineHeight: 18,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: touchTarget.minHeight,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.tray,
  },
  chipText: {
    ...typography.caption,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  outerTray: { borderRadius: radius.xl - 4, padding: 12, gap: 8 },
  questionHeader: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.textPrimary,
    paddingHorizontal: 4,
  },
  innerCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg - 4,
    padding: spacing.md,
    gap: 10,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.xs,
  },
  intentTag: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.textSecondary,
  },
  answerText: { ...typography.body, color: colors.textPrimary, lineHeight: 21 },
  citations: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
    gap: 6,
  },
  citationTitle: {
    ...typography.micro,
    color: colors.textSecondary,
    fontWeight: "700",
  },
  citationPills: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  citationChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.tray,
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  citationItem: { ...typography.micro, fontWeight: "600", color: colors.ink },
  composerOuter: {
    paddingHorizontal: spacing.screen,
    paddingVertical: spacing.xs + 2,
    backgroundColor: colors.bg,
  },
  composerPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.tray,
    borderRadius: radius.pill,
    paddingLeft: spacing.md,
    paddingRight: 5,
    paddingVertical: 5,
  },
  input: {
    flex: 1,
    minHeight: touchTarget.minHeight,
    color: colors.textPrimary,
    ...typography.body,
  },
  sendCircle: {
    minWidth: touchTarget.minWidth,
    minHeight: touchTarget.minHeight,
    borderRadius: 22,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.78 },
});
