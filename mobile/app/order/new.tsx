import { TranslatedText } from "../../src/components/TranslatedText";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiError } from "../../src/api/client";
import { PaymentMode } from "../../src/api/types";
import { AppIcon } from "../../src/components/AppIcon";
import {
  ErrorCard,
  ModeAndStatusBanners,
} from "../../src/components/StateViews";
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
import { formatPkr, multiplyIntegerPaisa } from "../../src/utils/money";

export default function NewOrderScreen() {
  const router = useRouter();
  const { isRtl, copy } = useI18n();
  const { mode, sellerId, isOffline, apiClient } = useSession();
  const preview = usePreviewStore();
  const queryClient = useQueryClient();

  const isPreview = mode === "preview";

  const productsQuery = useQuery({
    queryKey: ["seller", sellerId, "products"],
    queryFn: () => apiClient.listProducts({ limit: 50 }),
    enabled: !isPreview && !isOffline,
  });

  const customersQuery = useQuery({
    queryKey: ["seller", sellerId, "customers"],
    queryFn: () => apiClient.listCustomers({ limit: 50 }),
    enabled: !isPreview && !isOffline,
  });

  const products = useMemo(
    () => (isPreview ? preview.products : (productsQuery.data?.items ?? [])),
    [isPreview, preview.products, productsQuery.data?.items],
  );

  const customers = useMemo(
    () => (isPreview ? preview.customers : (customersQuery.data ?? [])),
    [isPreview, preview.customers, customersQuery.data],
  );

  const [selectedCustomerId, setSelectedCustomerId] =
    useState<string>("cust-sara");
  const [customCustomerInput, setCustomCustomerInput] = useState("");
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("PREPAID");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const activeCustomerId = customCustomerInput.trim() || selectedCustomerId;

  const selectedLines = useMemo(() => {
    return products
      .map((p) => ({
        product: p,
        qty: quantities[p.id] ?? 0,
      }))
      .filter((entry) => entry.qty > 0);
  }, [products, quantities]);

  const totalPaisa = useMemo(() => {
    return selectedLines.reduce(
      (sum, entry) =>
        sum + multiplyIntegerPaisa(entry.product.price_paisa, entry.qty),
      0,
    );
  }, [selectedLines]);

  const adjustQty = (productId: string, delta: number, maxAvail: number) => {
    setQuantities((prev) => {
      const current = prev[productId] ?? 0;
      const next = Math.max(0, Math.min(maxAvail, current + delta));
      return { ...prev, [productId]: next };
    });
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!activeCustomerId) {
        throw new Error("Select or enter a customer first.");
      }
      if (selectedLines.length === 0) {
        throw new Error("Add at least one catalog item to confirm an order.");
      }
      const payload = {
        customer_id: activeCustomerId,
        items: selectedLines.map((l) => ({
          product_id: l.product.id,
          quantity: l.qty,
        })),
        payment_mode: paymentMode,
        confirmed: true as const,
      };

      if (isPreview) {
        return preview.createOrderPreview(payload);
      }
      return apiClient.createOrder(payload);
    },
    onSuccess: async (created) => {
      setErrMsg(null);
      if (!isPreview) {
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "orders"],
        });
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "products"],
        });
        await queryClient.invalidateQueries({
          queryKey: ["seller", sellerId, "metrics"],
        });
      }
      router.replace(`/order/${encodeURIComponent(created.id)}`);
    },
    onError: (err) => {
      setErrMsg(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Order creation failed.",
      );
    },
  });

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
          <TranslatedText text={"New Order"} />
        </Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <ModeAndStatusBanners isOffline={isOffline} />
        {errMsg ? <ErrorCard message={errMsg} /> : null}

        {/* Obsidian Live Total Hero */}
        <View style={styles.heroCard}>
          <Text style={styles.heroCaption}>
            <TranslatedText text={"Catalog-Priced Order Total"} />
          </Text>
          <Text style={styles.heroAmount}>{formatPkr(totalPaisa)}</Text>
          <Text style={styles.heroMeta}>
            {selectedLines.reduce((acc, l) => acc + l.qty, 0)}{" "}
            <TranslatedText text={"items selected ·"} leading />{" "}
            {paymentMode === "PREPAID"
              ? "Prepaid (Trust Layer verification required before dispatch)"
              : "Cash on delivery"}
          </Text>
        </View>

        {/* Payment Mode Selector */}
        <View style={[styles.outerTray, glassCardSubtle]}>
          <Text style={styles.trayTitle}>
            <TranslatedText text={"Payment Mode"} />
          </Text>
          <View style={styles.modeSegment}>
            {(
              [
                { id: "PREPAID", label: "Prepaid (Bank / Wallet)" },
                { id: "COD", label: "Cash on Delivery" },
              ] as const
            ).map((opt) => {
              const active = paymentMode === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setPaymentMode(opt.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[styles.modeBtn, active && styles.modeBtnActive]}
                >
                  <Text
                    style={[
                      styles.modeBtnText,
                      active && styles.modeBtnTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Customer Selector */}
        <View style={[styles.outerTray, glassCardSubtle]}>
          <Text style={styles.trayTitle}>
            <TranslatedText text={"Customer"} />
          </Text>
          <View style={styles.innerCard}>
            {customers.length > 0 ? (
              <View style={styles.customerChips}>
                {customers.map((c) => {
                  const selected =
                    customCustomerInput.trim().length === 0 &&
                    selectedCustomerId === c.id;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => {
                        setCustomCustomerInput("");
                        setSelectedCustomerId(c.id);
                      }}
                      accessibilityRole="button"
                      style={[
                        styles.custChip,
                        selected && styles.custChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.custChipText,
                          selected && styles.custChipTextActive,
                        ]}
                      >
                        {c.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <TextInput
              value={customCustomerInput}
              onChangeText={setCustomCustomerInput}
              placeholder={copy("Or enter custom customer ID...")}
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              style={styles.input}
            />
          </View>
        </View>

        {/* Catalog Line Items */}
        <View style={[styles.outerTray, glassCardSubtle]}>
          <Text style={styles.trayTitle}>
            <TranslatedText
              text={"Catalog Products (Stock Reserved on Confirm)"}
            />
          </Text>
          <View style={styles.innerCard}>
            {products.map((prod, idx) => {
              const qty = quantities[prod.id] ?? 0;
              return (
                <View
                  key={prod.id}
                  style={[
                    styles.prodRow,
                    idx < products.length - 1 && styles.rowBorder,
                    isRtl && styles.rowRtl,
                  ]}
                >
                  <View style={styles.flex}>
                    <Text style={styles.prodName}>{prod.name}</Text>
                    <Text style={styles.prodMeta}>
                      {formatPkr(prod.price_paisa)} · {prod.available_stock}{" "}
                      <TranslatedText text={"available"} />
                    </Text>
                  </View>

                  <View style={styles.stepperControls}>
                    <Pressable
                      onPress={() =>
                        adjustQty(prod.id, -1, prod.available_stock)
                      }
                      disabled={qty === 0}
                      accessibilityRole="button"
                      accessibilityLabel={`Decrease ${prod.name}`}
                      style={[styles.qtyCircle, qty === 0 && styles.disabled]}
                    >
                      <Text style={styles.qtyBtnSymbol}>-</Text>
                    </Pressable>

                    <Text style={styles.qtyValue}>{qty}</Text>

                    <Pressable
                      onPress={() =>
                        adjustQty(prod.id, 1, prod.available_stock)
                      }
                      disabled={qty >= prod.available_stock}
                      accessibilityRole="button"
                      accessibilityLabel={`Increase ${prod.name}`}
                      style={[
                        styles.qtyCircleDark,
                        qty >= prod.available_stock && styles.disabled,
                      ]}
                    >
                      <AppIcon
                        name="plus"
                        size={14}
                        color={colors.textOnPrimary}
                        strokeWidth={2.5}
                      />
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        </View>

        {/* Submit CTA */}
        <Pressable
          onPress={() => createMutation.mutate()}
          disabled={
            isOffline || selectedLines.length === 0 || createMutation.isPending
          }
          accessibilityRole="button"
          style={({ hovered, pressed }) => [
            styles.confirmBtn,
            (isOffline || selectedLines.length === 0) && styles.disabled,
            hovered && selectedLines.length > 0 && buttonHoverLift,
            pressed && styles.pressed,
          ]}
        >
          {createMutation.isPending ? (
            <ActivityIndicator color={colors.textOnPrimary} />
          ) : (
            <>
              <AppIcon
                name="check-circle"
                size={18}
                color={colors.textOnPrimary}
              />
              <Text style={styles.confirmBtnText}>
                <TranslatedText text={"Confirm Order ·"} trailing />
                {formatPkr(totalPaisa)}
              </Text>
            </>
          )}
        </Pressable>
      </ScrollView>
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
  navTitle: {
    ...typography.screenTitle,
    color: colors.textPrimary,
  },
  content: {
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.xl,
    gap: 14,
  },
  heroCard: {
    backgroundColor: colors.ink,
    borderRadius: radius.xl,
    padding: 20,
    gap: 4,
  },
  heroCaption: {
    ...typography.caption,
    color: colors.textOnDarkMuted,
  },
  heroAmount: {
    ...typography.balanceHero,
    color: colors.textOnPrimary,
  },
  heroMeta: {
    ...typography.micro,
    color: colors.textOnDarkMuted,
    marginTop: 4,
  },
  outerTray: {
    borderRadius: radius.xl - 4,
    padding: 12,
    gap: 8,
  },
  trayTitle: {
    ...typography.caption,
    fontWeight: "600",
    color: colors.textSecondary,
    paddingHorizontal: 4,
  },
  innerCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg - 4,
    padding: spacing.md,
    gap: 12,
  },
  modeSegment: {
    flexDirection: "row",
    backgroundColor: "#E9ECF2",
    borderRadius: radius.pill,
    padding: 4,
    gap: 4,
  },
  modeBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  modeBtnActive: {
    backgroundColor: colors.ink,
  },
  modeBtnText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: "600",
  },
  modeBtnTextActive: {
    color: colors.textOnPrimary,
    fontWeight: "700",
  },
  customerChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  custChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.tray,
    borderWidth: 1,
    borderColor: colors.border,
  },
  custChipActive: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  custChipText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: "600",
  },
  custChipTextActive: {
    color: colors.textOnPrimary,
  },
  input: {
    minHeight: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.tray,
    paddingHorizontal: spacing.md,
    color: colors.textPrimary,
    ...typography.body,
  },
  prodRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    paddingVertical: 4,
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: 12,
  },
  prodName: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  prodMeta: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  stepperControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  qtyCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.tray,
    alignItems: "center",
    justifyContent: "center",
  },
  qtyCircleDark: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  qtyBtnSymbol: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.textPrimary,
    lineHeight: 20,
  },
  qtyValue: {
    ...typography.cardTitle,
    fontWeight: "700",
    color: colors.textPrimary,
    minWidth: 18,
    textAlign: "center",
  },
  confirmBtn: {
    minHeight: 54,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  confirmBtnText: {
    ...typography.bodyMedium,
    fontWeight: "700",
    color: colors.textOnPrimary,
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.8,
  },
});
