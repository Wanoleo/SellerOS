import { TranslatedText } from "../../src/components/TranslatedText";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiError } from "../../src/api/client";
import type {
  SmsProposalRequest,
  StatementProposal,
  CsvImportRequest,
} from "../../src/api/types";
import { parsePkr } from "../../src/utils/money";
import { AIAdvisory } from "../../src/components/AIAdvisory";
import { isAmbiguousOutcomeStatus } from "../../src/utils/idempotency";
import { AppIcon } from "../../src/components/AppIcon";
import {
  EmptyCard,
  ErrorCard,
  ModeAndStatusBanners,
  SkeletonBlock,
} from "../../src/components/StateViews";
import { StatusPill } from "../../src/components/StatusPill";
import { useI18n } from "../../src/i18n/context";
import { usePreviewStore } from "../../src/preview/PreviewDataStore";
import { useSession } from "../../src/state/sessionContext";
import {
  buttonHoverLift,
  darkGlassChip,
  glassCardHover,
  glassCardSubtle,
} from "../../src/theme/glass";
import {
  colors,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../../src/theme/tokens";

type IntakeMode = "csv" | "sms";

export default function MerchantRecordsScreen() {
  const router = useRouter();
  const { t, isRtl, copy } = useI18n();
  const { mode, sellerId, isOffline, apiClient } = useSession();
  const preview = usePreviewStore();
  const queryClient = useQueryClient();

  const [intakeMode, setIntakeMode] = useState<IntakeMode>("csv");
  const [csvText, setCsvText] = useState("");
  const [sourceName, setSourceName] = useState("meezan_bank_csv");

  const [smsSource, setSmsSource] = useState("");
  const [smsRef, setSmsRef] = useState("");
  const [smsRupees, setSmsRupees] = useState("");
  const [smsTimestamp, setSmsTimestamp] = useState("");
  const [smsSenderLast4, setSmsSenderLast4] = useState("");
  const [smsAttested, setSmsAttested] = useState(false);
  const [csvAttested, setCsvAttested] = useState(false);
  const [pendingSms, setPendingSms] = useState<SmsProposalRequest>();
  const [pendingCsv, setPendingCsv] = useState<CsvImportRequest>();
  const [staged, setStaged] = useState<StatementProposal>();

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const isPreview = mode === "preview";

  const statementsQuery = useQuery({
    queryKey: ["seller", sellerId, "statements"],
    queryFn: () => apiClient.listStatements({ limit: 30 }),
    enabled: !isPreview && !isOffline,
  });

  const importCsvMutation = useMutation({
    mutationFn: async () => {
      if (!csvText.trim()) throw new Error("Paste CSV statement rows first.");
      if (!csvAttested)
        throw new Error("Review and confirm the merchant CSV first.");
      if (isPreview) {
        return preview.importCsvPreview(sourceName, csvText);
      }
      const payload = pendingCsv ?? {
        source: "csv",
        csv_text: csvText,
      };
      setPendingCsv(payload);
      return apiClient.importCsvStatement(payload);
    },
    onSuccess: async (res) => {
      setErrMsg(null);
      setCsvText("");
      setPendingCsv(undefined);
      setCsvAttested(false);
      setFeedback(
        `Imported ${res.imported_rows} rows (status: ${res.status}). Dispatch still requires separate approval.`,
      );
      if (!isPreview) {
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "statements"],
        });
      }
    },
    onError: (err) => {
      if (
        err instanceof ApiError &&
        !isAmbiguousOutcomeStatus(err.status || undefined)
      )
        setPendingCsv(undefined);
      setErrMsg(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "CSV import failed.",
      );
    },
  });

  const smsProposalMutation = useMutation({
    mutationFn: async () => {
      const amountPaisa = parsePkr(smsRupees);
      if (!smsRef.trim()) {
        throw new Error("Enter the bank SMS transaction reference.");
      }
      if (
        !/(Z|[+-]\d{2}:\d{2})$/i.test(smsTimestamp) ||
        !Number.isFinite(Date.parse(smsTimestamp))
      )
        throw new Error(
          "Enter the actual payment timestamp with timezone; never use the current time as a replacement.",
        );
      if (smsSenderLast4 && !/^\d{4}$/.test(smsSenderLast4))
        throw new Error("Sender last four must contain exactly four digits.");
      if (isPreview) {
        return preview.createSmsProposalPreview({
          source: smsSource.trim() || "bank_sms",
          reference: smsRef.trim(),
          amountPaisa,
          senderLast4: smsSenderLast4.trim(),
        });
      }
      const payload = pendingSms ?? {
        source: "sms",
        rows: [
          {
            reference: smsRef.trim(),
            amount_paisa: amountPaisa,
            timestamp: smsTimestamp,
            sender_last4: smsSenderLast4.trim() || null,
          },
        ],
      };
      setPendingSms(payload);
      return apiClient.createSmsProposal(payload);
    },
    onSuccess: async (proposal) => {
      setPendingSms(undefined);
      setSmsAttested(false);
      if (!isPreview) setStaged(proposal as StatementProposal);
      setErrMsg(null);
      setFeedback(
        "Bank SMS proposal staged. Review and tap Confirm below so the Trust Layer can match held claims.",
      );
      if (!isPreview) {
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "statements"],
        });
      }
    },
    onError: (err) => {
      if (
        err instanceof ApiError &&
        !isAmbiguousOutcomeStatus(err.status || undefined)
      )
        setPendingSms(undefined);
      setErrMsg(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "SMS proposal failed.",
      );
    },
  });

  const previewSms = useMutation({
    mutationFn: () => apiClient.previewMerchantText(smsSource),
    onSuccess: (result) => {
      setSmsRef(result.reference ?? "");
      const paisa =
        result.amount_paisa === null ? null : BigInt(result.amount_paisa);
      setSmsRupees(
        paisa === null
          ? ""
          : `${paisa / 100n}.${(paisa % 100n).toString().padStart(2, "0")}`,
      );
      setSmsTimestamp(result.timestamp ?? "");
      setSmsSenderLast4(result.sender_last4 ?? "");
      setFeedback(
        result.warnings.length
          ? `Review required: ${result.warnings.join(", ")}`
          : "Review these extracted fields against your merchant message before importing.",
      );
      setErrMsg(null);
    },
    onError: () =>
      setErrMsg(
        "Message preview unavailable. You can enter verified merchant fields manually.",
      ),
  });

  const confirmMutation = useMutation({
    mutationFn: async (params: { id: string; version: number }) => {
      if (isPreview) {
        preview.confirmStatementPreview(params.id);
        return null;
      }
      return apiClient.confirmStatement(params.id, params.version);
    },
    onSuccess: async () => {
      setStaged(undefined);
      setSmsAttested(false);
      setSmsSource("");
      setSmsRef("");
      setSmsRupees("");
      setSmsTimestamp("");
      setSmsSenderLast4("");
      setErrMsg(null);
      setFeedback(
        isPreview
          ? "Merchant record confirmed! Matching held claims (e.g. #ORD-10488) were reconciled to VERIFIED."
          : "Merchant record confirmed. Matching held claims can now be re-investigated.",
      );
      if (!isPreview) {
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "statements"],
        });
      }
    },
    onError: (err) => {
      setErrMsg(
        err instanceof ApiError ? err.message : "Could not confirm statement.",
      );
    },
  });

  const statements = isPreview
    ? preview.statements
    : (statementsQuery.data?.items ?? []);
  const confirmedCount = statements.filter(
    (s) => s.status === "confirmed",
  ).length;
  const pendingCount = statements.length - confirmedCount;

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
        <Text style={styles.navTitle}>{t.moreMerchantRecords}</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={!isPreview && statementsQuery.isRefetching}
            onRefresh={() => void statementsQuery.refetch()}
            tintColor={colors.ink}
          />
        }
      >
        <ModeAndStatusBanners isOffline={isOffline} />

        {/* Obsidian Trust Layer Hero */}
        <View style={styles.heroCard}>
          <Text style={styles.heroCaption}>
            <TranslatedText text={"Authoritative Payment Evidence"} />
          </Text>
          <Text style={styles.heroTitle}>
            <TranslatedText text={"Merchant Records"} />
          </Text>
          <Text style={styles.heroSub}>
            <TranslatedText
              text={
                "INV-2: Screenshots never verify payment on their own. Confirmed CSV statements and bank SMS records unlock verification."
              }
            />
          </Text>

          <View style={[styles.heroStats, isRtl && styles.rowRtl]}>
            <View style={[styles.statPill, darkGlassChip]}>
              <Text style={styles.statNum}>{confirmedCount}</Text>
              <Text style={styles.statLabel}>
                <TranslatedText text={"Confirmed"} />
              </Text>
            </View>
            <View style={[styles.statPill, darkGlassChip]}>
              <Text style={styles.statNum}>{pendingCount}</Text>
              <Text style={styles.statLabel}>
                <TranslatedText text={"Pending review"} />
              </Text>
            </View>
          </View>
        </View>

        {feedback ? (
          <View style={styles.feedbackBox}>
            <AppIcon name="check-circle" size={16} color={colors.emerald} />
            <Text style={styles.feedbackText}>{feedback}</Text>
          </View>
        ) : null}

        {errMsg ? <ErrorCard message={errMsg} /> : null}

        {/* Segmented Intake Tray: CSV vs Bank SMS */}
        <View style={[styles.outerTray, glassCardSubtle]}>
          <View style={[styles.trayTop, isRtl && styles.rowRtl]}>
            <Text style={styles.trayTitle}>
              <TranslatedText text={"Add Merchant Record"} />
            </Text>
            <View style={styles.segmentWrap}>
              <Pressable
                onPress={() => setIntakeMode("csv")}
                accessibilityRole="tab"
                accessibilityState={{ selected: intakeMode === "csv" }}
                style={[
                  styles.segBtn,
                  intakeMode === "csv" && styles.segBtnActive,
                ]}
              >
                <Text
                  style={[
                    styles.segText,
                    intakeMode === "csv" && styles.segTextActive,
                  ]}
                >
                  <TranslatedText text={"Bank CSV"} />
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setIntakeMode("sms")}
                accessibilityRole="tab"
                accessibilityState={{ selected: intakeMode === "sms" }}
                style={[
                  styles.segBtn,
                  intakeMode === "sms" && styles.segBtnActive,
                ]}
              >
                <Text
                  style={[
                    styles.segText,
                    intakeMode === "sms" && styles.segTextActive,
                  ]}
                >
                  <TranslatedText text={"SMS Proposal"} />
                </Text>
              </Pressable>
            </View>
          </View>

          {intakeMode === "csv" ? (
            <View style={styles.innerCard}>
              <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
                <Text style={[styles.meta, styles.flex]} numberOfLines={2}>
                  <TranslatedText
                    text={
                      "Columns: reference, amount (PKR), timestamp, sender_last4. Include a header row."
                    }
                  />
                </Text>
                <Pressable
                  onPress={() =>
                    setCsvText(
                      "reference,amount,timestamp,sender_last4\nSYNTHETIC-EXAMPLE,100.00,2026-12-04T10:00:00+05:00,1234",
                    )
                  }
                  disabled={!isPreview || !!pendingCsv}
                  accessibilityRole="button"
                  style={styles.samplePill}
                >
                  <Text style={styles.samplePillText}>
                    <TranslatedText text={"Fill sample"} />
                  </Text>
                </Pressable>
              </View>
              <TextInput
                value={sourceName}
                onChangeText={setSourceName}
                placeholder={copy("Source label (e.g. meezan_csv)")}
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
              <TextInput
                value={csvText}
                onChangeText={setCsvText}
                editable={!pendingCsv && !importCsvMutation.isPending}
                placeholder={copy(
                  "TXN-9F4AC201,1000000,2026-12-02T05:24:00Z,4821",
                )}
                placeholderTextColor={colors.textMuted}
                multiline
                style={[styles.input, styles.csvArea]}
              />
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: csvAttested }}
                onPress={() => setCsvAttested(!csvAttested)}
                disabled={!!pendingCsv || importCsvMutation.isPending}
              >
                <Text style={styles.meta}>
                  {csvAttested ? "☑" : "☐"}{" "}
                  <TranslatedText
                    text={
                      "I reviewed this exact CSV from my merchant records and authorize import."
                    }
                    leading
                  />
                </Text>
              </Pressable>
              <Pressable
                onPress={() => importCsvMutation.mutate()}
                disabled={
                  isOffline || importCsvMutation.isPending || !csvAttested
                }
                accessibilityRole="button"
                style={({ hovered, pressed }) => [
                  styles.primaryBtn,
                  isOffline && styles.disabled,
                  hovered && buttonHoverLift,
                  pressed && styles.pressed,
                ]}
              >
                <AppIcon name="upload" size={16} color={colors.textOnPrimary} />
                <Text style={styles.primaryBtnText}>
                  <TranslatedText text={"Stage CSV Statement"} />
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.innerCard}>
              <Text style={styles.meta}>
                <TranslatedText
                  text={
                    "Propose a bank credit SMS row. Human confirmation is required before allocation."
                  }
                />
              </Text>
              <TextInput
                value={smsSource}
                onChangeText={setSmsSource}
                placeholder={copy(
                  "Paste your own merchant credit SMS or wallet message",
                )}
                multiline
                editable={
                  !staged && !pendingSms && !smsProposalMutation.isPending
                }
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
              {!staged && !pendingSms && !smsProposalMutation.isPending && (
                <AIAdvisory
                  key={smsSource}
                  task="merchant_text"
                  text={smsSource}
                  onResult={(value) => {
                    if (!("rows" in value) || !value.rows[0]) return;
                    const row = value.rows[0];
                    setSmsRef(row.reference ?? "");
                    const amount =
                      row.amount_paisa == null
                        ? null
                        : BigInt(row.amount_paisa);
                    setSmsRupees(
                      amount === null
                        ? ""
                        : `${amount / 100n}.${(amount % 100n).toString().padStart(2, "0")}`,
                    );
                    setSmsTimestamp(row.timestamp ?? "");
                    setSmsSenderLast4(row.sender_last4 ?? "");
                    setSmsAttested(false);
                    setFeedback(
                      value.warnings.length
                        ? value.warnings.join("; ")
                        : "AI preview loaded. Review every field and confirm your own merchant credit record.",
                    );
                  }}
                />
              )}
              <Pressable
                accessibilityRole="button"
                onPress={() => previewSms.mutate()}
                disabled={
                  isPreview ||
                  isOffline ||
                  !smsSource.trim() ||
                  !!staged ||
                  !!pendingSms ||
                  previewSms.isPending
                }
              >
                <Text style={styles.meta}>
                  <TranslatedText text={"Preview message fields"} />
                </Text>
              </Pressable>
              <View style={styles.twoInputs}>
                <TextInput
                  value={smsRef}
                  editable={
                    !staged && !pendingSms && !smsProposalMutation.isPending
                  }
                  onChangeText={setSmsRef}
                  placeholder={copy("Reference ID")}
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, styles.flex]}
                />
                <TextInput
                  value={smsRupees}
                  editable={
                    !staged && !pendingSms && !smsProposalMutation.isPending
                  }
                  onChangeText={setSmsRupees}
                  placeholder={copy("PKR (e.g. 10000)")}
                  placeholderTextColor={colors.textMuted}
                  keyboardType="number-pad"
                  style={[styles.input, styles.flex]}
                />
              </View>
              <TextInput
                value={smsTimestamp}
                onChangeText={setSmsTimestamp}
                placeholder={copy(
                  "Actual payment timestamp: 2026-12-04T10:00:00+05:00",
                )}
                accessibilityLabel={copy(
                  "Actual merchant payment timestamp with timezone",
                )}
                editable={
                  !staged && !pendingSms && !smsProposalMutation.isPending
                }
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
              <TextInput
                value={smsSenderLast4}
                editable={
                  !staged && !pendingSms && !smsProposalMutation.isPending
                }
                onChangeText={setSmsSenderLast4}
                placeholder={copy("Sender account last 4 digits (optional)")}
                placeholderTextColor={colors.textMuted}
                maxLength={4}
                keyboardType="number-pad"
                style={styles.input}
              />
              <Pressable
                onPress={() => smsProposalMutation.mutate()}
                disabled={
                  isOffline || smsProposalMutation.isPending || !!staged
                }
                accessibilityRole="button"
                style={({ hovered, pressed }) => [
                  styles.primaryBtn,
                  isOffline && styles.disabled,
                  hovered && buttonHoverLift,
                  pressed && styles.pressed,
                ]}
              >
                <AppIcon
                  name="file-spreadsheet"
                  size={16}
                  color={colors.textOnPrimary}
                />
                <Text style={styles.primaryBtnText}>
                  <TranslatedText text={"Create SMS Proposal"} />
                </Text>
              </Pressable>
              {staged && (
                <View>
                  <Text style={styles.meta}>
                    <TranslatedText text={"Proposal"} trailing />
                    {staged.id}
                    <TranslatedText
                      text={". No merchant record is confirmed yet."}
                    />
                  </Text>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: smsAttested }}
                    onPress={() => setSmsAttested(!smsAttested)}
                  >
                    <Text style={styles.meta}>
                      {smsAttested ? "☑" : "☐"}{" "}
                      <TranslatedText
                        text={
                          "I reviewed the reference, credit amount and actual timestamp from my own merchant record."
                        }
                        leading
                      />
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={!smsAttested || confirmMutation.isPending}
                    onPress={() =>
                      confirmMutation.mutate({
                        id: staged.id,
                        version: staged.version ?? 1,
                      })
                    }
                  >
                    <Text style={styles.primaryBtnText}>
                      <TranslatedText text={"Confirm merchant record"} />
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>
          )}
        </View>

        {/* Statements List */}
        <Text style={[styles.sectionTitle, isRtl && styles.textRtl]}>
          <TranslatedText text={"Imported Statements & SMS Proposals"} />
        </Text>
        {!isPreview && statementsQuery.isLoading ? (
          <SkeletonBlock height={88} />
        ) : statements.length === 0 ? (
          <EmptyCard
            icon="file-spreadsheet"
            message="No merchant statements imported yet."
          />
        ) : (
          statements.map((stmt) => {
            const isConfirmed = stmt.status === "confirmed";
            return (
              <View
                key={stmt.id}
                style={[
                  styles.stmtCard,
                  glassCardSubtle,
                  !isConfirmed && styles.stmtPendingBorder,
                ]}
              >
                <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {stmt.source}
                  </Text>
                  <StatusPill
                    label={isConfirmed ? "Confirmed" : "Needs confirmation"}
                    tone={isConfirmed ? "emerald" : "amber"}
                  />
                </View>
                <Text style={styles.meta}>
                  <TranslatedText text={"Rows:"} trailing />
                  {stmt.imported_rows}/{stmt.row_count}{" "}
                  <TranslatedText text={"· Duplicates:"} leading />{" "}
                  {stmt.duplicate_rows} · v{stmt.version}
                </Text>

                {stmt.row_errors.length > 0 ? (
                  <Text style={styles.errRowText}>
                    {stmt.row_errors.length}{" "}
                    <TranslatedText text={"row parse warnings"} leading />
                  </Text>
                ) : null}

                {!isConfirmed ? (
                  <Pressable
                    onPress={() =>
                      confirmMutation.mutate({
                        id: stmt.id,
                        version: stmt.version,
                      })
                    }
                    disabled={isOffline || confirmMutation.isPending}
                    accessibilityRole="button"
                    style={({ hovered, pressed }) => [
                      styles.confirmStmtBtn,
                      isOffline && styles.disabled,
                      hovered && glassCardHover,
                      pressed && styles.pressed,
                    ]}
                  >
                    <AppIcon
                      name="check-circle"
                      size={16}
                      color={colors.textOnPrimary}
                    />
                    <Text style={styles.confirmStmtText}>
                      <TranslatedText
                        text={"Confirm as Authoritative Record"}
                      />
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })
        )}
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
    backgroundColor: colors.bg,
  },
  rowRtl: { flexDirection: "row-reverse" },
  textRtl: { textAlign: "right" },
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
  heroCard: {
    backgroundColor: colors.ink,
    borderRadius: radius.xl,
    padding: 20,
    gap: 8,
  },
  heroCaption: { ...typography.caption, color: colors.textOnDarkMuted },
  heroTitle: { ...typography.heroTitle, color: colors.textOnPrimary },
  heroSub: {
    ...typography.caption,
    color: colors.textOnDarkMuted,
    lineHeight: 18,
  },
  heroStats: { flexDirection: "row", gap: 8, marginTop: 4 },
  statPill: {
    flex: 1,
    borderRadius: radius.md,
    paddingVertical: 8,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  statNum: { ...typography.sectionTitle, color: colors.textOnPrimary },
  statLabel: { ...typography.caption, color: colors.textOnDarkMuted },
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
  outerTray: {
    borderRadius: radius.xl - 4,
    padding: 12,
    gap: 10,
  },
  trayTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 4,
  },
  trayTitle: {
    ...typography.cardTitle,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  segmentWrap: {
    flexDirection: "row",
    backgroundColor: "#E9ECF2",
    borderRadius: radius.pill,
    padding: 3,
    gap: 2,
  },
  segBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  segBtnActive: { backgroundColor: colors.surface },
  segText: {
    ...typography.micro,
    color: colors.textSecondary,
    fontWeight: "600",
  },
  segTextActive: { color: colors.ink, fontWeight: "700" },
  innerCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg - 4,
    padding: spacing.md,
    gap: 10,
  },
  twoInputs: {
    flexDirection: "row",
    gap: 8,
  },
  samplePill: {
    backgroundColor: colors.tray,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  samplePillText: { ...typography.micro, fontWeight: "700", color: colors.ink },
  sectionTitle: {
    ...typography.sectionTitle,
    color: colors.textPrimary,
    marginTop: 2,
  },
  stmtCard: {
    borderRadius: radius.lg + 2,
    padding: spacing.md,
    gap: 8,
  },
  stmtPendingBorder: {
    borderColor: colors.amberBorder,
  },
  cardTitle: {
    ...typography.cardTitle,
    fontWeight: "700",
    color: colors.textPrimary,
    flex: 1,
  },
  meta: { ...typography.caption, color: colors.textSecondary, flexShrink: 1 },
  errRowText: { ...typography.caption, color: colors.red },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.xs,
  },
  input: {
    minHeight: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.tray,
    paddingHorizontal: spacing.md,
    color: colors.textPrimary,
    ...typography.body,
  },
  csvArea: {
    minHeight: 76,
    borderRadius: radius.md,
    paddingTop: 10,
    textAlignVertical: "top",
  },
  primaryBtn: {
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  primaryBtnText: {
    ...typography.bodyMedium,
    color: colors.textOnPrimary,
    fontWeight: "700",
  },
  confirmStmtBtn: {
    minHeight: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    marginTop: 2,
  },
  confirmStmtText: {
    ...typography.caption,
    color: colors.textOnPrimary,
    fontWeight: "700",
  },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.78 },
});
