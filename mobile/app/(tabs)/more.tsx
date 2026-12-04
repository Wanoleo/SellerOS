import { TranslatedText } from "../../src/components/TranslatedText";
import { formatOrderCode } from "../../src/utils/displayLabels";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "../../src/components/AppHeader";
import { AppIcon, AppIconName } from "../../src/components/AppIcon";
import { ModeAndStatusBanners } from "../../src/components/StateViews";
import { useI18n } from "../../src/i18n/context";
import { usePreviewStore } from "../../src/preview/PreviewDataStore";
import { PREVIEW_BUSINESS } from "../../src/preview/fixtures";
import { useSession } from "../../src/state/sessionContext";
import {
  buttonHoverLift,
  darkGlassChip,
  glassCardHover,
  glassCardSubtle,
  glassPillOnDark,
  glassPillOnDarkHover,
} from "../../src/theme/glass";
import {
  colors,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../../src/theme/tokens";
export default function MoreScreen() {
  const router = useRouter();
  const { t, isRtl, locale, setLocale, copy } = useI18n();
  const {
    mode,
    sellerId,
    businessName,
    isOffline,
    setOfflineSimulated,
    switchSeller,
    exitPreviewToSignIn,
    enterPreviewMode,
    signOut,
    apiClient,
  } = useSession();
  const preview = usePreviewStore();

  const [nextSellerInput, setNextSellerInput] = useState(sellerId);
  const isPreview = mode === "preview";

  const productsQuery = useQuery({
    queryKey: ["seller", sellerId, "products"],
    queryFn: () => apiClient.listProducts({ limit: 50 }),
    enabled: !isPreview && !isOffline,
  });

  const statementsQuery = useQuery({
    queryKey: ["seller", sellerId, "statements"],
    queryFn: () => apiClient.listStatements({ limit: 30 }),
    enabled: !isPreview && !isOffline,
  });

  const auditQuery = useQuery({
    queryKey: ["seller", sellerId, "audit", null],
    queryFn: () => apiClient.listAudit({ limit: 30 }),
    enabled: !isPreview && !isOffline,
  });

  const products = isPreview
    ? preview.products
    : (productsQuery.data?.items ?? []);
  const statements = isPreview
    ? preview.statements
    : (statementsQuery.data?.items ?? []);
  const customersCount = isPreview ? preview.customers.length : 0;
  const pendingDraftsCount = isPreview
    ? preview.drafts.filter((d) => d.status === "pending").length
    : 0;
  const auditCount = isPreview
    ? preview.audit.length
    : (auditQuery.data?.items.length ?? 0);

  const lowStockCount = products.filter((p) => p.low_stock).length;
  const pendingStatementsCount = statements.filter(
    (s) => s.status !== "confirmed",
  ).length;

  const bentoTiles: {
    title: string;
    subtitle: string;
    badge: string;
    badgeTone: "amber" | "emerald" | "neutral";
    icon: AppIconName;
    iconBg: string;
    iconColor: string;
    route:
      | "/more/inventory"
      | "/more/records"
      | "/more/customers"
      | "/more/drafts"
      | "/more/copilot"
      | "/more/activity"
      | "/more/evidence"
      | "/more/jobs";
  }[] = [
    {
      title: "Background tasks",
      subtitle: "Progress & results",
      badge: "This session",
      badgeTone: "neutral",
      icon: "clock",
      iconBg: "#FFF1E6",
      iconColor: "#A34C14",
      route: "/more/jobs",
    },
    {
      title: t.moreInventory,
      subtitle: `${products.length} catalog items`,
      badge: lowStockCount > 0 ? `${lowStockCount} low stock` : "Stock healthy",
      badgeTone: lowStockCount > 0 ? "amber" : "emerald",
      icon: "layers",
      iconBg: "#E8EEFF",
      iconColor: "#2646C6",
      route: "/more/inventory",
    },
    {
      title: "Records",
      subtitle: "Bank CSV & SMS",
      badge:
        pendingStatementsCount > 0
          ? `${pendingStatementsCount} pending`
          : `${statements.length} confirmed`,
      badgeTone: pendingStatementsCount > 0 ? "amber" : "emerald",
      icon: "file-spreadsheet",
      iconBg: "#E6F6EE",
      iconColor: "#0B6B41",
      route: "/more/records",
    },
    {
      title: "Customers",
      subtitle: "Profiles & history",
      badge: isPreview ? `${customersCount} saved` : "Encrypted CRM",
      badgeTone: "neutral",
      icon: "users",
      iconBg: "#FCE9EE",
      iconColor: "#9C2645",
      route: "/more/customers",
    },
    {
      title: "Draft Replies",
      subtitle: "Polite follow-ups",
      badge:
        pendingDraftsCount > 0
          ? `${pendingDraftsCount} awaiting OK`
          : "Human gated",
      badgeTone: pendingDraftsCount > 0 ? "amber" : "emerald",
      icon: "mail",
      iconBg: "#FEF4E6",
      iconColor: "#B54708",
      route: "/more/drafts",
    },
    {
      title: "Copilot",
      subtitle: "Verified Q&A",
      badge: "Read-only AI",
      badgeTone: "neutral",
      icon: "sparkles",
      iconBg: "#EFEAFF",
      iconColor: "#5735B8",
      route: "/more/copilot",
    },
    {
      title: "Audit Log",
      subtitle: "Immutable trail",
      badge: `${auditCount} events`,
      badgeTone: "neutral",
      icon: "shield-check",
      iconBg: "#EEF2FF",
      iconColor: "#4338CA",
      route: "/more/activity",
    },
    {
      title: "Evidence explorer",
      subtitle: "Find transaction relationships",
      badge: "Seller scoped",
      badgeTone: "neutral",
      icon: "shield-check",
      iconBg: "#EEF2FF",
      iconColor: "#4338CA",
      route: "/more/evidence",
    },
  ];

  const matchHours = Math.round(
    (isPreview ? (preview.settings.match_window_seconds ?? 86400) : 86400) /
      3600,
  );
  const maxDiscountPct = (
    (isPreview ? (preview.settings.max_discount_bps ?? 500) : 500) / 100
  ).toFixed(0);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <AppHeader titleOverride={t.moreTitle} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <ModeAndStatusBanners isOffline={isOffline} />

        {/* Storefront Glass Hero Card */}
        <View style={styles.storeHero}>
          <View pointerEvents="none" style={styles.heroGlow} />

          <View style={[styles.storeTopRow, isRtl && styles.rowRtl]}>
            <View style={[styles.profileIdentity, isRtl && styles.rowRtl]}>
              <View style={[styles.profileAvatarGlass, darkGlassChip]}>
                <AppIcon
                  name="user"
                  size={20}
                  color={colors.textOnPrimary}
                  strokeWidth={2}
                />
              </View>
              <View style={styles.flex}>
                <Text
                  style={[styles.storeName, isRtl && styles.textRtl]}
                  numberOfLines={1}
                >
                  {isPreview ? PREVIEW_BUSINESS.ownerName : businessName}
                </Text>
                <Text
                  style={[styles.storeSub, isRtl && styles.textRtl]}
                  numberOfLines={1}
                >
                  <TranslatedText text={"Store Owner ·"} trailing />
                  {formatOrderCode(sellerId)}
                </Text>
              </View>
            </View>

            <Pressable
              onPress={() =>
                void (isPreview ? exitPreviewToSignIn() : enterPreviewMode())
              }
              accessibilityRole="button"
              style={({ hovered, pressed }) => [
                styles.heroSwitchPill,
                glassPillOnDark,
                hovered && glassPillOnDarkHover,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.heroSwitchText}>
                {isPreview ? "Connect API" : "Preview"}
              </Text>
            </Pressable>
          </View>

          <View style={[styles.heroStatsRow, isRtl && styles.rowRtl]}>
            <View style={[styles.heroStatPill, darkGlassChip]}>
              <Text style={styles.heroStatValue}>{products.length}</Text>
              <Text style={styles.heroStatLabel}>
                <TranslatedText text={"Products"} />
              </Text>
            </View>
            <View style={[styles.heroStatPill, darkGlassChip]}>
              <Text style={styles.heroStatValue}>{statements.length}</Text>
              <Text style={styles.heroStatLabel}>
                <TranslatedText text={"Statements"} />
              </Text>
            </View>
            <View style={[styles.heroStatPill, darkGlassChip]}>
              <Text style={styles.heroStatValue}>{auditCount}</Text>
              <Text style={styles.heroStatLabel}>
                <TranslatedText text={"Audited"} />
              </Text>
            </View>
          </View>
        </View>

        {/* 3x2 Bento Operations Grid */}
        <View style={styles.bentoGrid}>
          {[0, 2, 4].map((rowStart) => (
            <View
              key={rowStart}
              style={[styles.bentoRow, isRtl && styles.rowRtl]}
            >
              {bentoTiles.slice(rowStart, rowStart + 2).map((tile) => (
                <Pressable
                  key={tile.route}
                  onPress={() => router.push(tile.route)}
                  accessibilityRole="button"
                  style={({ hovered, pressed }) => [
                    styles.bentoCard,
                    glassCardSubtle,
                    hovered && glassCardHover,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={[styles.bentoTop, isRtl && styles.rowRtl]}>
                    <View
                      style={[
                        styles.bentoIcon,
                        { backgroundColor: tile.iconBg },
                      ]}
                    >
                      <AppIcon
                        name={tile.icon}
                        size={18}
                        color={tile.iconColor}
                      />
                    </View>
                    <AppIcon
                      name={isRtl ? "arrow-left" : "arrow-right"}
                      size={15}
                      color={colors.textMuted}
                    />
                  </View>

                  <View style={styles.bentoBody}>
                    <Text
                      style={[styles.bentoTitle, isRtl && styles.textRtl]}
                      numberOfLines={1}
                    >
                      {tile.title}
                    </Text>
                    <Text
                      style={[styles.bentoSub, isRtl && styles.textRtl]}
                      numberOfLines={1}
                    >
                      {tile.subtitle}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.bentoBadge,
                      tile.badgeTone === "amber"
                        ? styles.badgeAmber
                        : tile.badgeTone === "emerald"
                          ? styles.badgeEmerald
                          : styles.badgeNeutral,
                    ]}
                  >
                    <Text
                      style={[
                        styles.bentoBadgeText,
                        tile.badgeTone === "amber"
                          ? { color: colors.amber }
                          : tile.badgeTone === "emerald"
                            ? { color: colors.emerald }
                            : { color: colors.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      {tile.badge}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </View>
          ))}
        </View>

        {/* Owner Settings Featured Card */}
        <Pressable
          onPress={() => router.push("/more/settings")}
          accessibilityRole="button"
          style={({ hovered, pressed }) => [
            styles.settingsCard,
            glassCardSubtle,
            isRtl && styles.rowRtl,
            hovered && glassCardHover,
            pressed && styles.pressed,
          ]}
        >
          <View style={styles.settingsIconCircle}>
            <AppIcon name="sliders" size={18} color={colors.textOnPrimary} />
          </View>
          <View style={styles.flex}>
            <Text style={[styles.bentoTitle, isRtl && styles.textRtl]}>
              {t.moreSettings}
            </Text>
            <Text
              style={[styles.bentoSub, isRtl && styles.textRtl]}
              numberOfLines={1}
            >
              <TranslatedText text={"Match window"} trailing />
              {matchHours}
              <TranslatedText text={"h · Max discount"} trailing />
              {maxDiscountPct}%
            </Text>
          </View>
          <AppIcon
            name={isRtl ? "chevron-left" : "chevron-right"}
            size={18}
            color={colors.textSecondary}
          />
        </Pressable>

        {/* Preferences & Safety Tray */}
        <View style={[styles.outerTray, glassCardSubtle]}>
          <Text style={[styles.trayTitle, isRtl && styles.textRtl]}>
            <TranslatedText text={"Preferences & Safety"} />
          </Text>
          <View style={styles.innerCard}>
            {/* Segmented Language Selector */}
            <View
              style={[
                styles.controlRow,
                styles.rowBorder,
                isRtl && styles.rowRtl,
              ]}
            >
              <Text style={styles.rowTitle}>{t.languageToggleLabel}</Text>
              <View style={styles.langSegment}>
                <Pressable
                  onPress={() => setLocale("en")}
                  accessibilityRole="button"
                  style={[
                    styles.langOpt,
                    locale === "en" && styles.langOptActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.langOptText,
                      locale === "en" && styles.langOptTextActive,
                    ]}
                  >
                    <TranslatedText text={"English"} />
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setLocale("ur")}
                  accessibilityRole="button"
                  style={[
                    styles.langOpt,
                    locale === "ur" && styles.langOptActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.langOptText,
                      locale === "ur" && styles.langOptTextActive,
                    ]}
                  >
                    اردو
                  </Text>
                </Pressable>
              </View>
            </View>

            <View
              style={[
                styles.controlRow,
                !isPreview && styles.rowBorder,
                isRtl && styles.rowRtl,
              ]}
            >
              <View style={styles.flex}>
                <Text style={[styles.rowTitle, isRtl && styles.textRtl]}>
                  <TranslatedText text={"Offline safety guard"} />
                </Text>
                <Text style={[styles.rowSub, isRtl && styles.textRtl]}>
                  <TranslatedText
                    text={"Blocks approvals & dispatch when disconnected"}
                  />
                </Text>
              </View>
              <Switch
                value={isOffline}
                onValueChange={setOfflineSimulated}
                trackColor={{ false: colors.borderStrong, true: colors.ink }}
              />
            </View>

            {!isPreview ? (
              <View style={styles.sellerSwitchBox}>
                <Text style={styles.rowSub}>
                  <TranslatedText
                    text={
                      "Switch seller tenant (purges cached queries & temp files)"
                    }
                  />
                </Text>
                <View style={[styles.switchRow, isRtl && styles.rowRtl]}>
                  <TextInput
                    value={nextSellerInput}
                    onChangeText={setNextSellerInput}
                    autoCapitalize="none"
                    style={styles.input}
                    placeholder={copy("demo-bakery")}
                  />
                  <Pressable
                    onPress={() => void switchSeller(nextSellerInput)}
                    accessibilityRole="button"
                    style={({ hovered }) => [
                      styles.blackPillSmall,
                      hovered && buttonHoverLift,
                    ]}
                  >
                    <Text style={styles.blackPillSmallText}>
                      <TranslatedText text={"Switch"} />
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : null}
          </View>
        </View>

        {!isPreview ? (
          <Pressable
            onPress={() => void signOut()}
            accessibilityRole="button"
            style={({ hovered, pressed }) => [
              styles.signOutBtn,
              hovered && buttonHoverLift,
              pressed && styles.pressed,
            ]}
          >
            <AppIcon name="log-out" size={17} color={colors.red} />
            <Text style={styles.signOutText}>{t.signOut}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  flex: {
    flex: 1,
  },
  content: {
    paddingHorizontal: spacing.screen,
    paddingTop: 4,
    paddingBottom: spacing.lg,
    gap: 14,
  },
  rowRtl: {
    flexDirection: "row-reverse",
  },
  textRtl: {
    textAlign: "right",
  },
  storeHero: {
    backgroundColor: colors.ink,
    borderRadius: radius.xl,
    padding: 20,
    gap: 16,
    overflow: "hidden",
    position: "relative",
    ...Platform.select({
      default: {
        boxShadow: "0px 14px 30px rgba(15, 17, 21, 0.13)",
      },
    }),
  },
  heroGlow: {
    position: "absolute",
    top: -50,
    right: -34,
    width: 165,
    height: 165,
    borderRadius: 82,
    ...Platform.select({
      web: {
        backgroundColor: "rgba(124, 152, 255, 0.22)",
        filter: "blur(44px)",
      } as unknown as object,
      default: {
        backgroundColor: "transparent",
      },
    }),
  },
  storeTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  profileIdentity: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  profileAvatarGlass: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  storeName: {
    ...typography.heroTitle,
    fontSize: 18,
    color: colors.textOnPrimary,
  },
  storeSub: {
    ...typography.caption,
    color: colors.textOnDarkMuted,
    marginTop: 2,
  },
  heroSwitchPill: {
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    minHeight: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  heroSwitchText: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.ink,
  },
  heroStatsRow: {
    flexDirection: "row",
    gap: 8,
  },
  heroStatPill: {
    flex: 1,
    borderRadius: radius.md,
    paddingVertical: 9,
    paddingHorizontal: 10,
    alignItems: "center",
    gap: 2,
  },
  heroStatValue: {
    ...typography.sectionTitle,
    color: colors.textOnPrimary,
  },
  heroStatLabel: {
    ...typography.micro,
    color: colors.textOnDarkMuted,
  },
  bentoGrid: {
    gap: 10,
  },
  bentoRow: {
    flexDirection: "row",
    gap: 10,
  },
  bentoCard: {
    flex: 1,
    borderRadius: radius.lg + 2,
    padding: 15,
    gap: 11,
  },
  bentoTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  bentoIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  bentoBody: {
    gap: 2,
  },
  bentoTitle: {
    ...typography.cardTitle,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  bentoSub: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  bentoBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  badgeAmber: {
    backgroundColor: colors.amberBg,
  },
  badgeEmerald: {
    backgroundColor: colors.emeraldBg,
  },
  badgeNeutral: {
    backgroundColor: colors.surface,
  },
  bentoBadgeText: {
    ...typography.micro,
    fontWeight: "700",
  },
  settingsCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderRadius: radius.lg + 2,
    padding: 15,
  },
  settingsIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  outerTray: {
    borderRadius: radius.xl - 4,
    padding: 12,
    gap: 8,
  },
  trayTitle: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: "600",
    paddingHorizontal: 6,
  },
  innerCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg - 4,
    overflow: "hidden",
  },
  controlRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    minHeight: 56,
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  rowSub: {
    ...typography.micro,
    color: colors.textSecondary,
    marginTop: 2,
  },
  langSegment: {
    flexDirection: "row",
    backgroundColor: colors.tray,
    borderRadius: radius.pill,
    padding: 3,
    gap: 2,
  },
  langOpt: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  langOptActive: {
    backgroundColor: colors.ink,
  },
  langOptText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: "600",
  },
  langOptTextActive: {
    color: colors.textOnPrimary,
    fontWeight: "700",
  },
  blackPillSmall: {
    minHeight: 38,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  blackPillSmallText: {
    ...typography.caption,
    color: colors.textOnPrimary,
    fontWeight: "700",
  },
  sellerSwitchBox: {
    padding: spacing.md,
    gap: spacing.xs,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  input: {
    flex: 1,
    minHeight: touchTarget.minHeight,
    borderRadius: radius.pill,
    backgroundColor: colors.tray,
    paddingHorizontal: spacing.md,
    color: colors.textPrimary,
    ...typography.body,
  },
  signOutBtn: {
    minHeight: 50,
    borderRadius: radius.pill,
    backgroundColor: colors.redBg,
    borderWidth: 1,
    borderColor: colors.redBorder,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
  },
  signOutText: {
    ...typography.bodyMedium,
    color: colors.red,
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.78,
  },
});
