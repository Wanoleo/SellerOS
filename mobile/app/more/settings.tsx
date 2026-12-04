import { DemoWorkbench } from "../../src/components/DemoWorkbench";
import { AccountControls } from "../../src/components/AccountControls";
import { TranslatedText } from "../../src/components/TranslatedText";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiError } from "../../src/api/client";
import { AppIcon } from "../../src/components/AppIcon";
import {
  ErrorCard,
  ModeAndStatusBanners,
  SkeletonBlock,
} from "../../src/components/StateViews";
import { StatusPill } from "../../src/components/StatusPill";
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

export default function SettingsScreen() {
  const router = useRouter();
  const { t, isRtl, copy } = useI18n();
  const { mode, sellerId, isOffline, apiClient } = useSession();
  const preview = usePreviewStore();
  const queryClient = useQueryClient();

  const isPreview = mode === "preview";

  const bizQuery = useQuery({
    queryKey: ["seller", sellerId, "settings", "business"],
    queryFn: () => apiClient.getBusinessSettings(),
    enabled: !isPreview && !isOffline,
  });

  const resQuery = useQuery({
    queryKey: ["seller", sellerId, "settings", "reservation"],
    queryFn: () => apiClient.getReservationSettings(),
    enabled: !isPreview && !isOffline,
  });

  const privacyQuery = useQuery({
    queryKey: ["seller", sellerId, "privacy", "policy"],
    queryFn: () => apiClient.getPrivacyPolicy(),
    enabled: !isPreview && !isOffline,
  });

  const currentSettings = isPreview ? preview.settings : bizQuery.data;
  const reservationSettings = isPreview
    ? preview.reservationSettings
    : resQuery.data;
  const privacyPolicy = isPreview ? preview.privacyPolicy : privacyQuery.data;

  const [matchWindowDraft, setMatchWindowDraft] = useState<string | null>(null);
  const [maxDiscountDraft, setMaxDiscountDraft] = useState<string | null>(null);
  const [restockDaysDraft, setRestockDaysDraft] = useState<string | null>(null);
  const [ttlDraft, setTtlDraft] = useState<string | null>(null);
  const [expiryDraft, setExpiryDraft] = useState<boolean | null>(null);
  const [languageDraft, setLanguageDraft] = useState<string | null>(null);
  const [dispatchRole, setDispatchRole] = useState<
    "owner_only" | "owner_or_staff" | null
  >(null);
  const [outboundRole, setOutboundRole] = useState<
    "owner_only" | "owner_or_staff" | null
  >(null);
  const [evidenceDaysDraft, setEvidenceDaysDraft] = useState<string | null>(
    null,
  );
  const [chatDaysDraft, setChatDaysDraft] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const matchWindow =
    matchWindowDraft ?? String(currentSettings?.match_window_seconds ?? 86400);
  const maxDiscountBps =
    maxDiscountDraft ?? String(currentSettings?.max_discount_bps ?? 500);
  const restockDays =
    restockDaysDraft ?? String(currentSettings?.restock_days ?? 7);
  const reservationTtl =
    ttlDraft ?? String(reservationSettings?.reservation_ttl_seconds ?? 21600);
  const expiryEnabled =
    expiryDraft ?? reservationSettings?.reservation_ttl_seconds !== null;
  const businessLanguage = languageDraft ?? currentSettings?.language ?? "en";
  const evidenceDays =
    evidenceDaysDraft ?? String(privacyPolicy?.evidence_days ?? 30);
  const chatDays = chatDaysDraft ?? String(privacyPolicy?.chat_days ?? 90);

  const saveBizMutation = useMutation({
    mutationFn: async () => {
      const mw = Number(matchWindow);
      const md = Number(maxDiscountBps);
      const rd = Number(restockDays);
      const ttl = expiryEnabled ? Number(reservationTtl) : null;
      if (
        !Number.isSafeInteger(mw) ||
        mw < 60 ||
        mw > 86400 ||
        !Number.isSafeInteger(md) ||
        md < 0 ||
        md > 10000 ||
        !Number.isSafeInteger(rd) ||
        rd < 1 ||
        rd > 30 ||
        (ttl !== null &&
          (!Number.isSafeInteger(ttl) || ttl < 60 || ttl > 604800))
      ) {
        throw new Error(copy("All numeric settings must be valid integers."));
      }
      if (isPreview) {
        preview.updateSettingsPreview({
          match_window_seconds: mw,
          max_discount_bps: md,
          restock_days: rd,
          language: businessLanguage,
          dispatch_approval_role:
            dispatchRole ??
            currentSettings?.dispatch_approval_role ??
            "owner_or_staff",
          outbound_approval_role:
            outboundRole ??
            currentSettings?.outbound_approval_role ??
            "owner_or_staff",
        });
        preview.updateReservationSettingsPreview(ttl);
        return null;
      }
      await apiClient.updateBusinessSettings({
        expected_version: currentSettings?.version ?? 1,
        match_window_seconds: mw,
        max_discount_bps: md,
        restock_days: rd,
        language: businessLanguage,
        dispatch_approval_role:
          dispatchRole ??
          currentSettings?.dispatch_approval_role ??
          "owner_or_staff",
        outbound_approval_role:
          outboundRole ??
          currentSettings?.outbound_approval_role ??
          "owner_or_staff",
      });
      if (reservationSettings) {
        await apiClient.updateReservationSettings({
          expected_version: reservationSettings.version,
          reservation_ttl_seconds: ttl,
        });
      }
      return null;
    },
    onSuccess: async () => {
      setErrMsg(null);
      setFeedback(copy("Owner business & reservation settings saved."));
      if (!isPreview) {
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "settings"],
        });
      }
    },
    onError: (err) => {
      if (err instanceof ApiError && err.isForbidden) {
        setErrMsg(t.forbiddenBody);
      } else if (err instanceof ApiError && err.isConflict) {
        setErrMsg(
          "Settings changed on the server (409). Refreshing latest version.",
        );
        void bizQuery.refetch();
      } else {
        setErrMsg(
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : "Save failed.",
        );
      }
    },
  });

  const savePrivacyMutation = useMutation({
    mutationFn: async () => {
      const evD = Number.parseInt(evidenceDays, 10);
      const chD = Number.parseInt(chatDays, 10);
      if (
        !Number.isFinite(evD) ||
        evD < 1 ||
        !Number.isFinite(chD) ||
        chD < 1
      ) {
        throw new Error(copy("Retention days must be positive integers."));
      }
      if (isPreview) {
        preview.updatePrivacyPolicyPreview(evD, chD);
        return null;
      }
      return apiClient.updatePrivacyPolicy({
        expected_version: privacyPolicy?.version ?? 1,
        evidence_days: evD,
        chat_days: chD,
      });
    },
    onSuccess: async () => {
      setErrMsg(null);
      setFeedback(copy("Data retention policy updated."));
      if (!isPreview) {
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "privacy"],
        });
      }
    },
    onError: (err) => {
      setErrMsg(
        err instanceof ApiError ? err.message : "Privacy policy update failed.",
      );
    },
  });

  const scenarioMutation = useMutation({
    mutationFn: async (scenarioName: string) => {
      if (isPreview) {
        return preview.launchScenarioPreview(scenarioName);
      }
      const res = await apiClient.launchScenario(
        scenarioName === "golden_path" ? "golden" : scenarioName,
      );
      return res.note;
    },
    onSuccess: async (note) => {
      setErrMsg(null);
      setFeedback(note);
      if (!isPreview) {
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "orders"],
        });
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "conversations"],
        });
      }
    },
    onError: (err) => {
      setErrMsg(
        err instanceof ApiError ? err.message : "Scenario launch failed.",
      );
    },
  });

  const loadErr = !isPreview ? (bizQuery.error as ApiError | null) : null;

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
        <Text style={styles.navTitle}>{t.moreSettings}</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <ModeAndStatusBanners isOffline={isOffline} />

        {feedback ? (
          <View style={styles.feedbackBox}>
            <AppIcon name="check-circle" size={16} color={colors.emerald} />
            <Text style={styles.feedbackText}>{feedback}</Text>
          </View>
        ) : null}

        {errMsg ? <ErrorCard message={errMsg} /> : null}

        {loadErr?.isForbidden ? (
          <View style={[styles.outerTray, glassCardSubtle]}>
            <StatusPill label={t.forbiddenTitle} tone="red" />
            <Text style={styles.meta}>{t.forbiddenBody}</Text>
          </View>
        ) : loadErr ? (
          <ErrorCard
            message={loadErr.message}
            requestId={loadErr.requestId}
            onRetry={() => void bizQuery.refetch()}
          />
        ) : !isPreview && bizQuery.isLoading ? (
          <SkeletonBlock height={180} />
        ) : (
          <>
            {/* Owner Business & Reservation Settings */}
            <View style={[styles.outerTray, glassCardSubtle]}>
              <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
                <Text style={styles.trayTitle}>
                  {copy("Owner Trust & Pricing Rules")}
                </Text>
                <StatusPill
                  label={`v${currentSettings?.version ?? 1}`}
                  tone="neutral"
                />
              </View>

              <View style={styles.innerCard}>
                <Text style={styles.label}>
                  {isRtl ? "کاروبار کی زبان" : "Business reply language"}
                </Text>
                {(["en", "ur", "roman_ur"] as const).map((language) => (
                  <Pressable
                    key={language}
                    accessibilityRole="radio"
                    accessibilityState={{
                      checked: businessLanguage === language,
                    }}
                    onPress={() => setLanguageDraft(language)}
                    style={styles.scenarioBtn}
                  >
                    <Text style={styles.scenarioText}>
                      {language === "en"
                        ? "English"
                        : language === "ur"
                          ? "اردو"
                          : "Roman Urdu"}
                    </Text>
                  </Pressable>
                ))}
                <View style={styles.field}>
                  <Text style={styles.label}>
                    {copy("Payment match window (seconds)")}
                  </Text>
                  <TextInput
                    accessibilityLabel={copy("Payment match window (seconds)")}
                    value={matchWindow}
                    onChangeText={setMatchWindowDraft}
                    keyboardType="number-pad"
                    style={styles.input}
                  />
                </View>

                <View style={styles.field}>
                  <Text style={styles.label}>
                    {copy("Max discount (basis points, 500 = 5%)")}
                  </Text>
                  <TextInput
                    accessibilityLabel={copy(
                      "Max discount (basis points, 500 = 5%)",
                    )}
                    value={maxDiscountBps}
                    onChangeText={setMaxDiscountDraft}
                    keyboardType="number-pad"
                    style={styles.input}
                  />
                </View>

                <View style={styles.twoCols}>
                  <View style={styles.flex}>
                    <Text style={styles.label}>
                      {copy("Restock window (days)")}
                    </Text>
                    <TextInput
                      accessibilityLabel={copy("Restock window (days)")}
                      value={restockDays}
                      onChangeText={setRestockDaysDraft}
                      keyboardType="number-pad"
                      style={styles.input}
                    />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.label}>
                      {copy("Reservation TTL (sec)")}
                    </Text>
                    <Pressable
                      accessibilityRole="switch"
                      accessibilityLabel={
                        isRtl ? "ریزرویشن کی میعاد" : "Reservation expiry"
                      }
                      accessibilityState={{ checked: expiryEnabled }}
                      onPress={() => setExpiryDraft(!expiryEnabled)}
                      style={styles.scenarioBtn}
                    >
                      <Text style={styles.scenarioText}>
                        {expiryEnabled
                          ? isRtl
                            ? "میعاد فعال ہے"
                            : "Expiry enabled"
                          : isRtl
                            ? "میعاد بند ہے"
                            : "Expiry disabled"}
                      </Text>
                    </Pressable>
                    <TextInput
                      accessibilityLabel={copy("Reservation TTL (sec)")}
                      value={reservationTtl}
                      onChangeText={setTtlDraft}
                      editable={expiryEnabled}
                      keyboardType="number-pad"
                      style={styles.input}
                    />
                  </View>
                </View>

                <Pressable
                  onPress={() => saveBizMutation.mutate()}
                  disabled={isOffline || saveBizMutation.isPending}
                  accessibilityRole="button"
                  style={({ hovered, pressed }) => [
                    styles.primaryBtn,
                    isOffline && styles.disabled,
                    hovered && buttonHoverLift,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.primaryBtnText}>
                    {copy("Save Owner Rules")}
                  </Text>
                </Pressable>
              </View>
            </View>

            <View style={[styles.outerTray, glassCardSubtle]}>
              <Text style={styles.trayTitle}>
                {isRtl ? "انسانی منظوری" : "Human approval policy"}
              </Text>
              {(["dispatch", "outbound"] as const).map((kind) => (
                <View key={kind}>
                  <Text style={styles.label}>
                    {kind === "dispatch"
                      ? isRtl
                        ? "ترسیل کی منظوری"
                        : "Dispatch approval"
                      : isRtl
                        ? "پیغام بھیجنے کی منظوری"
                        : "Outbound message approval"}
                  </Text>
                  {(["owner_only", "owner_or_staff"] as const).map((role) => (
                    <Pressable
                      key={role}
                      accessibilityRole="radio"
                      accessibilityState={{
                        checked:
                          (kind === "dispatch"
                            ? (dispatchRole ??
                              currentSettings?.dispatch_approval_role)
                            : (outboundRole ??
                              currentSettings?.outbound_approval_role)) ===
                          role,
                      }}
                      onPress={() =>
                        kind === "dispatch"
                          ? setDispatchRole(role)
                          : setOutboundRole(role)
                      }
                      style={{
                        minHeight: touchTarget.minHeight,
                        justifyContent: "center",
                      }}
                    >
                      <Text style={styles.meta}>
                        {role === "owner_only"
                          ? isRtl
                            ? "صرف مالک"
                            : "Owner only"
                          : isRtl
                            ? "مالک یا عملہ"
                            : "Owner or staff"}
                        {(kind === "dispatch"
                          ? (dispatchRole ??
                            currentSettings?.dispatch_approval_role ??
                            "owner_or_staff")
                          : (outboundRole ??
                            currentSettings?.outbound_approval_role ??
                            "owner_or_staff")) === role
                          ? " ✓"
                          : ""}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ))}
              <Text style={styles.meta}>
                {isRtl
                  ? "اوپر قواعد محفوظ کرنے کا بٹن دبائیں۔"
                  : "Use Save Owner Rules above to apply these choices."}
              </Text>
            </View>
            {/* Privacy & Retention */}
            <View style={[styles.outerTray, glassCardSubtle]}>
              <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
                <Text style={styles.trayTitle}>
                  {copy("Privacy & Media Retention (SEC-36)")}
                </Text>
                <StatusPill
                  label={`v${privacyPolicy?.version ?? 1}`}
                  tone="neutral"
                />
              </View>

              <View style={styles.innerCard}>
                <View style={styles.twoCols}>
                  <View style={styles.flex}>
                    <Text style={styles.label}>
                      <TranslatedText text={"Evidence days"} />
                    </Text>
                    <TextInput
                      accessibilityLabel={copy("Evidence retention days")}
                      value={evidenceDays}
                      onChangeText={setEvidenceDaysDraft}
                      keyboardType="number-pad"
                      style={styles.input}
                    />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.label}>
                      {copy("Chat retention days")}
                    </Text>
                    <TextInput
                      accessibilityLabel={copy("Chat retention days")}
                      value={chatDays}
                      onChangeText={setChatDaysDraft}
                      keyboardType="number-pad"
                      style={styles.input}
                    />
                  </View>
                </View>

                <Pressable
                  onPress={() => savePrivacyMutation.mutate()}
                  disabled={isOffline || savePrivacyMutation.isPending}
                  accessibilityRole="button"
                  style={({ hovered, pressed }) => [
                    styles.secondaryDarkBtn,
                    isOffline && styles.disabled,
                    hovered && buttonHoverLift,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.primaryBtnText}>
                    {copy("Update Retention Policy")}
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Labeled Simulator Scenarios */}
            <View style={[styles.outerTray, glassCardSubtle]}>
              <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
                <Text style={styles.trayTitle}>
                  {copy("Simulated Demo Scenarios (INV-6)")}
                </Text>
                <StatusPill
                  label={copy("Simulated")}
                  tone="amber"
                  icon="flask"
                />
              </View>

              <View style={styles.innerCard}>
                <Text style={styles.meta}>
                  {copy(
                    isPreview
                      ? "Seed synthetic test orders to exercise the Trust Layer golden path or duplicate receipt conflict guard. Never calls real bank or courier services."
                      : "Starts three synthetic chats. A worker handles replies; no receipts or merchant records are created.",
                  )}
                </Text>

                <View style={styles.twoCols}>
                  <Pressable
                    onPress={() => scenarioMutation.mutate("golden_path")}
                    disabled={isOffline || scenarioMutation.isPending}
                    accessibilityRole="button"
                    style={styles.scenarioBtn}
                  >
                    <AppIcon name="play" size={13} color={colors.ink} />
                    <Text style={styles.scenarioText}>
                      {copy(
                        isPreview ? "Golden Path" : "Start synthetic chats",
                      )}
                    </Text>
                  </Pressable>

                  {isPreview && (
                    <Pressable
                      onPress={() =>
                        scenarioMutation.mutate("duplicate_receipt")
                      }
                      disabled={isOffline || scenarioMutation.isPending}
                      accessibilityRole="button"
                      style={styles.scenarioBtn}
                    >
                      <AppIcon
                        name="alert-triangle"
                        size={13}
                        color={colors.amber}
                      />
                      <Text style={styles.scenarioText}>
                        {copy("Shared Receipt")}
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            </View>
          </>
        )}
        <AccountControls />
        <DemoWorkbench />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  rowRtl: { flexDirection: "row-reverse" },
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
    gap: 14,
  },
  feedbackBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.emeraldBg,
    borderColor: colors.emeraldBorder,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.sm + 2,
  },
  feedbackText: { ...typography.caption, color: colors.emerald, flex: 1 },
  outerTray: { borderRadius: radius.xl - 4, padding: 12, gap: 8 },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 4,
  },
  trayTitle: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  innerCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg - 4,
    padding: spacing.md,
    gap: 10,
  },
  meta: { ...typography.caption, color: colors.textSecondary, lineHeight: 18 },
  field: { gap: 4 },
  twoCols: { flexDirection: "row", gap: 10 },
  label: { ...typography.caption, color: colors.textSecondary },
  input: {
    minHeight: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.tray,
    paddingHorizontal: spacing.md,
    color: colors.textPrimary,
    ...typography.body,
  },
  primaryBtn: {
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  secondaryDarkBtn: {
    minHeight: 46,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: {
    ...typography.bodyMedium,
    color: colors.textOnPrimary,
    fontWeight: "700",
  },
  scenarioBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.tray,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  scenarioText: { ...typography.caption, fontWeight: "700", color: colors.ink },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.78 },
});
