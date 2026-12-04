import { TranslatedText } from "../../src/components/TranslatedText";
import { formatOrderCode } from "../../src/utils/displayLabels";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  Modal,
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
import { CustomerLanguage, CustomerView } from "../../src/api/types";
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
  glassCardHover,
  glassCardSubtle,
} from "../../src/theme/glass";
import {
  colors,
  getAvatarPalette,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../../src/theme/tokens";
import { formatPkr } from "../../src/utils/money";

export default function CustomersScreen() {
  const router = useRouter();
  const { isRtl, copy } = useI18n();
  const { mode, sellerId, isOffline, apiClient } = useSession();
  const preview = usePreviewStore();
  const queryClient = useQueryClient();
  const isPreview = mode === "preview";

  const [search, setSearch] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerView | null>(
    null,
  );
  const [modalOpen, setModalOpen] = useState(false);

  const [idInput, setIdInput] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [addressInput, setAddressInput] = useState("");
  const [prefsInput, setPrefsInput] = useState("");
  const [langInput, setLangInput] = useState<CustomerLanguage>("roman_ur");
  const [formErr, setFormErr] = useState<string | null>(null);

  const customersQuery = useQuery({
    queryKey: ["seller", sellerId, "customers"],
    queryFn: () => apiClient.listCustomers({ limit: 50 }),
    enabled: !isPreview && !isOffline,
  });

  const customerOrdersQuery = useQuery({
    queryKey: ["seller", sellerId, "customer-orders", selectedCustomer?.id],
    queryFn: () => apiClient.listCustomerOrders(selectedCustomer!.id),
    enabled: !isPreview && !isOffline && Boolean(selectedCustomer?.id),
  });

  const customers = useMemo(
    () => (isPreview ? preview.customers : (customersQuery.data ?? [])),
    [isPreview, preview.customers, customersQuery.data],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q),
    );
  }, [customers, search]);

  const openNew = () => {
    setSelectedCustomer(null);
    setIdInput(`cust-${Date.now().toString(36).slice(-4)}`);
    setNameInput("");
    setPhoneInput("+92-300-0000199");
    setAddressInput("");
    setPrefsInput("");
    setLangInput("roman_ur");
    setFormErr(null);
    setModalOpen(true);
  };

  const openEdit = (cust: CustomerView) => {
    setSelectedCustomer(cust);
    setIdInput(cust.id);
    setNameInput(cust.name);
    setPhoneInput(cust.phone);
    setAddressInput(cust.address);
    setPrefsInput(cust.preferences);
    setLangInput(
      cust.language === "ur" || cust.language === "roman_ur"
        ? cust.language
        : "en",
    );
    setFormErr(null);
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const cid = selectedCustomer?.id ?? idInput.trim();
      const cleanName = nameInput.trim();
      if (!cid || !cleanName) {
        throw new Error("Customer ID and name are required.");
      }
      const payload = {
        expected_version: selectedCustomer?.version ?? 0,
        name: cleanName,
        phone: phoneInput.trim(),
        address: addressInput.trim(),
        preferences: prefsInput.trim(),
        language: langInput,
      };
      if (isPreview) {
        return preview.upsertCustomerPreview(cid, payload);
      }
      return apiClient.upsertCustomer(cid, payload);
    },
    onSuccess: async () => {
      setModalOpen(false);
      setFormErr(null);
      if (!isPreview) {
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "customers"],
        });
      }
    },
    onError: (err) => {
      setFormErr(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Failed to save customer.",
      );
    },
  });

  const linkedOrders = useMemo(() => {
    if (!selectedCustomer) return [];
    if (isPreview) {
      return preview.orders.filter(
        (o) => o.customer_id === selectedCustomer.id,
      );
    }
    return customerOrdersQuery.data ?? [];
  }, [selectedCustomer, isPreview, preview.orders, customerOrdersQuery.data]);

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
        <Text style={styles.navTitle}>
          <TranslatedText text={"Customers"} />
        </Text>
        <Pressable
          onPress={openNew}
          accessibilityRole="button"
          style={({ hovered, pressed }) => [
            styles.addBtn,
            hovered && buttonHoverLift,
            pressed && styles.pressed,
          ]}
        >
          <AppIcon
            name="plus"
            size={14}
            color={colors.textOnPrimary}
            strokeWidth={2.5}
          />
          <Text style={styles.addBtnText}>
            <TranslatedText text={"Add"} />
          </Text>
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={!isPreview && customersQuery.isRefetching}
            onRefresh={() => void customersQuery.refetch()}
            tintColor={colors.ink}
          />
        }
      >
        <ModeAndStatusBanners isOffline={isOffline} />

        {/* Search Pill */}
        <View style={[styles.searchPill, isRtl && styles.rowRtl]}>
          <AppIcon name="search" size={17} color={colors.textSecondary} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={copy("Search customers or city...")}
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, isRtl && styles.textRtl]}
          />
        </View>

        {!isPreview && customersQuery.isLoading ? (
          <>
            <SkeletonBlock height={84} />
            <SkeletonBlock height={84} />
          </>
        ) : filtered.length === 0 ? (
          <EmptyCard icon="users" message="No matching customers found." />
        ) : (
          filtered.map((cust) => {
            const tone = getAvatarPalette(cust.name);
            const initials = cust.name
              .split(" ")
              .map((w) => w[0] ?? "")
              .join("")
              .slice(0, 2)
              .toUpperCase();
            const orderCount = isPreview
              ? preview.orders.filter((o) => o.customer_id === cust.id).length
              : null;

            return (
              <Pressable
                key={cust.id}
                onPress={() => openEdit(cust)}
                accessibilityRole="button"
                style={({ hovered, pressed }) => [
                  styles.card,
                  glassCardSubtle,
                  isRtl && styles.rowRtl,
                  hovered && glassCardHover,
                  pressed && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.avatar,
                    { backgroundColor: tone.bg, borderColor: tone.border },
                  ]}
                >
                  <Text style={[styles.avatarText, { color: tone.text }]}>
                    {initials || "CU"}
                  </Text>
                </View>

                <View style={styles.flex}>
                  <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
                    <Text style={styles.name} numberOfLines={1}>
                      {cust.name}
                    </Text>
                    <StatusPill
                      label={
                        cust.language === "roman_ur"
                          ? "Roman Urdu"
                          : cust.language === "ur"
                            ? "Urdu"
                            : "English"
                      }
                      tone="neutral"
                      icon="message-circle"
                    />
                  </View>
                  <Text style={styles.meta} numberOfLines={1}>
                    {cust.address || "No delivery address saved"}
                  </Text>
                  {orderCount !== null ? (
                    <Text style={styles.subMeta}>
                      {orderCount} {orderCount === 1 ? "order" : "orders"}{" "}
                      <TranslatedText
                        text={"· Encrypted tenant profile (v"}
                        leading
                      />
                      {cust.version})
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>

      {/* Customer Profile & Order History Modal */}
      <Modal
        visible={modalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setModalOpen(false)}
      >
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <View style={[styles.rowBetween, isRtl && styles.rowRtl]}>
              <Text style={styles.sheetTitle}>
                {selectedCustomer
                  ? selectedCustomer.name
                  : "New Customer Profile"}
              </Text>
              <Pressable
                onPress={() => setModalOpen(false)}
                accessibilityRole="button"
                style={styles.closeBtn}
              >
                <AppIcon name="x" size={17} color={colors.textSecondary} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.sheetBody}
            >
              {!selectedCustomer ? (
                <TextInput
                  value={idInput}
                  onChangeText={setIdInput}
                  placeholder={copy("Customer ID (e.g. cust-nadia)")}
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  style={styles.input}
                />
              ) : null}

              <TextInput
                value={nameInput}
                onChangeText={setNameInput}
                placeholder={copy("Full name")}
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />

              <TextInput
                value={phoneInput}
                onChangeText={setPhoneInput}
                placeholder={copy("Phone (synthetic in demo)")}
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />

              <TextInput
                value={addressInput}
                onChangeText={setAddressInput}
                placeholder={copy("Delivery address")}
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />

              <TextInput
                value={prefsInput}
                onChangeText={setPrefsInput}
                placeholder={copy("Delivery or product notes")}
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />

              <View style={styles.langRow}>
                {(
                  [
                    { id: "en", label: "English" },
                    { id: "roman_ur", label: "Roman Urdu" },
                    { id: "ur", label: "اردو" },
                  ] as const
                ).map((l) => {
                  const active = langInput === l.id;
                  return (
                    <Pressable
                      key={l.id}
                      onPress={() => setLangInput(l.id)}
                      accessibilityRole="button"
                      style={[styles.langChip, active && styles.langChipActive]}
                    >
                      <Text
                        style={[
                          styles.langText,
                          active && styles.langTextActive,
                        ]}
                      >
                        {l.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {formErr ? <ErrorCard message={formErr} /> : null}

              <Pressable
                onPress={() => saveMutation.mutate()}
                disabled={isOffline || saveMutation.isPending}
                accessibilityRole="button"
                style={styles.saveBtn}
              >
                <Text style={styles.saveBtnText}>
                  <TranslatedText text={"Save Profile"} />
                </Text>
              </Pressable>

              {selectedCustomer && linkedOrders.length > 0 ? (
                <View style={styles.historyBox}>
                  <Text style={styles.historyTitle}>
                    <TranslatedText text={"Order History"} />
                  </Text>
                  {linkedOrders.map((ord) => (
                    <Pressable
                      key={ord.id}
                      onPress={() => {
                        setModalOpen(false);
                        router.push(`/order/${encodeURIComponent(ord.id)}`);
                      }}
                      accessibilityRole="button"
                      style={styles.historyRow}
                    >
                      <Text style={styles.historyCode}>
                        {formatOrderCode(ord.id)}
                      </Text>
                      <Text style={styles.historyTotal}>
                        {formatPkr(ord.total_paisa)}
                      </Text>
                      <AppIcon
                        name="chevron-right"
                        size={15}
                        color={colors.textSecondary}
                      />
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  rowRtl: { flexDirection: "row-reverse" },
  textRtl: { textAlign: "right" },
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
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.ink,
    borderRadius: radius.pill,
    paddingHorizontal: 13,
    minHeight: 38,
    marginRight: 6,
  },
  addBtnText: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.textOnPrimary,
  },
  content: {
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.xl,
    gap: 10,
  },
  searchPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    minHeight: 48,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, ...typography.body, color: colors.textPrimary },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderRadius: radius.lg + 2,
    padding: spacing.md,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { ...typography.bodyMedium, fontWeight: "700" },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.xs,
  },
  name: {
    ...typography.cardTitle,
    fontWeight: "700",
    color: colors.textPrimary,
    flex: 1,
  },
  meta: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  subMeta: { ...typography.micro, color: colors.textMuted, marginTop: 3 },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 17, 21, 0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "86%",
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.screen,
    gap: 12,
  },
  sheetTitle: { ...typography.sectionTitle, color: colors.textPrimary },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.tray,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetBody: { gap: 10, paddingBottom: 16 },
  input: {
    minHeight: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.tray,
    paddingHorizontal: spacing.md,
    color: colors.textPrimary,
    ...typography.body,
  },
  langRow: { flexDirection: "row", gap: 8 },
  langChip: {
    flex: 1,
    minHeight: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.tray,
    alignItems: "center",
    justifyContent: "center",
  },
  langChipActive: { backgroundColor: colors.ink },
  langText: {
    ...typography.caption,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  langTextActive: { color: colors.textOnPrimary, fontWeight: "700" },
  saveBtn: {
    minHeight: 50,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  saveBtnText: {
    ...typography.bodyMedium,
    fontWeight: "700",
    color: colors.textOnPrimary,
  },
  historyBox: {
    marginTop: 8,
    backgroundColor: colors.tray,
    borderRadius: radius.lg,
    padding: 12,
    gap: 8,
  },
  historyTitle: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.textSecondary,
  },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  historyCode: {
    ...typography.bodyMedium,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  historyTotal: {
    ...typography.bodyMedium,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  pressed: { opacity: 0.8 },
});
