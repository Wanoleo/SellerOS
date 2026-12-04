import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { CustomerView, OrderView } from "../api/types";
import { useI18n } from "../i18n/context";
import { useSession } from "../state/sessionContext";
import { useDisplayNames } from "../state/useDisplayNames";
import {
  formatOrderStatusLabel,
  formatPaymentStatusShort,
} from "../utils/displayLabels";
import { formatPkr } from "../utils/money";
import {
  colors,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../theme/tokens";

export function PackingSlip({ order }: { order: OrderView }) {
  const { apiClient, mode, isOffline } = useSession();
  const { isRtl } = useI18n();
  const directory = useDisplayNames();
  const [customer, setCustomer] = useState<CustomerView>();
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    if (busy || isOffline || mode !== "api") return;
    setBusy(true);
    setError("");
    setConfirmed(false);
    try {
      setCustomer(await apiClient.getCustomer(order.customer_id));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Packing details unavailable.",
      );
    } finally {
      setBusy(false);
    }
  }

  const missingDeliveryDetails = Boolean(
    customer && (!customer.phone.trim() || !customer.address.trim()),
  );

  async function share() {
    if (
      !customer ||
      !confirmed ||
      !customer.phone.trim() ||
      !customer.address.trim()
    )
      return;
    try {
      await Share.share({
        title: "SellerOS packing details",
        message: [
          `SellerOS packing slip — NOT A PAYMENT RECEIPT`,
          `Order ${order.id} / version ${order.version}`,
          `${formatOrderStatusLabel(order.status)} / ${formatPaymentStatusShort(order.payment_status)}`,
          customer.name,
          customer.phone,
          customer.address,
          ...order.items.map((item) => {
            const productName =
              directory.productNames[item.product_id] ?? item.product_id;
            return `${item.quantity} × ${productName} @ ${formatPkr(item.unit_price_paisa)}`;
          }),
          `Total ${formatPkr(order.total_paisa)}`,
          "Does not book a courier or authorize dispatch.",
        ].join("\n"),
      });
    } catch {
      setError("Could not open the system share sheet.");
    }
  }

  return (
    <View style={styles.card}>
      <Text style={[styles.title, isRtl && styles.textRtl]}>
        {isRtl ? "پیکنگ سلپ کی تیاری" : "Packing preparation"}
      </Text>

      <Text style={[styles.sub, isRtl && styles.textRtl]}>
        {mode !== "api"
          ? isRtl
            ? "گاہک کا خفیہ پتہ اور پیکنگ سلپ لوڈ کرنے کے لیے API موڈ میں سائن ان کریں۔"
            : "Sign in to API mode to load encrypted customer delivery details for packing."
          : isRtl
            ? "پیکنگ سلپ ادائیگی کی رسید نہیں ہے اور نہ ہی ڈسپیچ کی اجازت دیتی ہے۔"
            : "Packing details are not a payment receipt and do not authorize courier dispatch."}
      </Text>

      <Pressable
        accessibilityRole="button"
        disabled={busy || isOffline || mode !== "api"}
        onPress={() => void load()}
        style={[
          styles.secondaryBtn,
          (busy || isOffline || mode !== "api") && styles.disabled,
        ]}
      >
        <Text style={styles.secondaryBtnText}>
          {isRtl ? "پیکنگ تفصیل تیار کریں" : "Prepare packing details"}
        </Text>
      </Pressable>

      {busy ? <ActivityIndicator color={colors.ink} /> : null}

      {customer && (
        <View style={styles.customerCard}>
          <Text style={[styles.customerText, isRtl && styles.textRtl]}>
            {customer.name || (isRtl ? "نام غائب ہے" : "Name missing")}
            {"\n"}
            {customer.phone || (isRtl ? "فون نمبر غائب ہے" : "Phone missing")}
            {"\n"}
            {customer.address ||
              (isRtl ? "ڈیلیوری کا پتہ غائب ہے" : "Delivery address missing")}
          </Text>

          {missingDeliveryDetails ? (
            <Text style={[styles.warnText, isRtl && styles.textRtl]}>
              {isRtl
                ? "شیئر کرنے سے پہلے چیٹ میں گاہک کا فون اور ڈیلیوری کا پتہ مکمل کریں۔"
                : "Phone and delivery address are required before sharing a packing slip. Update customer contact details in Chat first."}
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: confirmed }}
            onPress={() => setConfirmed((value) => !value)}
            style={styles.checkRow}
          >
            <Text style={[styles.checkText, isRtl && styles.textRtl]}>
              {confirmed ? "✓ " : "□ "}
              {isRtl
                ? "میں نے وصول کنندہ، فون اور پتہ چیک کر لیا ہے۔ شیئر کرنے سے یہ نجی تفصیل منتخب ایپ کو بھیجی جائے گی۔"
                : "I checked the recipient, phone and address. Sharing exports these private details to my chosen destination."}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={!confirmed || missingDeliveryDetails}
            onPress={() => void share()}
            style={[
              styles.primaryBtn,
              (!confirmed || missingDeliveryDetails) && styles.disabled,
            ]}
          >
            <Text style={styles.primaryBtnText}>
              {isRtl ? "سسٹم شیئر شیٹ کھولیں" : "Open system share sheet"}
            </Text>
          </Pressable>
        </View>
      )}

      {!!error && (
        <Text
          accessibilityRole="alert"
          style={[styles.errorText, isRtl && styles.textRtl]}
        >
          {error}
        </Text>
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
    padding: spacing.md,
    gap: spacing.xs + 2,
  },
  title: {
    ...typography.cardTitle,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  sub: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  textRtl: {
    textAlign: "right",
  },
  secondaryBtn: {
    minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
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
  customerCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm + 2,
    gap: spacing.xs,
  },
  customerText: {
    ...typography.body,
    color: colors.textPrimary,
  },
  warnText: {
    ...typography.caption,
    color: colors.amber,
    fontWeight: "600",
  },
  checkRow: {
    minHeight: touchTarget.minHeight,
    justifyContent: "center",
    paddingVertical: 4,
  },
  checkText: {
    ...typography.caption,
    color: colors.textPrimary,
  },
  primaryBtn: {
    minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.textOnPrimary,
  },
  errorText: {
    ...typography.caption,
    color: colors.red,
  },
  disabled: {
    opacity: 0.45,
  },
});
