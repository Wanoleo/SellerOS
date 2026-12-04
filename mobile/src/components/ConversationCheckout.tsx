import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import type { CustomerView, CustomerUpdateRequest } from "../api/types";
import { useSession } from "../state/sessionContext";
import { useI18n } from "../i18n/context";
import { ApiError } from "../api/client";
import {
  formatOrderCode,
  formatOrderStatusLabel,
  formatPaymentStatusShort,
} from "../utils/displayLabels";
import {
  colors,
  radius,
  spacing,
  touchTarget,
  typography,
} from "../theme/tokens";

export function ConversationCheckout({ customerId }: { customerId: string }) {
  const [open, setOpen] = useState(false);
  const { apiClient, mode, sellerId, isOffline } = useSession();
  const { isRtl } = useI18n();
  const router = useRouter();

  const profile = useQuery({
    queryKey: ["seller", sellerId, "checkout-customer", customerId],
    queryFn: () => apiClient.getCustomer(customerId),
    enabled: open && mode === "api" && !isOffline,
  });

  const orders = useQuery({
    queryKey: ["seller", sellerId, "checkout-orders", customerId],
    queryFn: () => apiClient.listCustomerOrders(customerId),
    enabled: open && mode === "api" && !isOffline,
  });

  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        style={[styles.toggleBtn, isRtl && styles.rowRtl]}
      >
        <Text style={[styles.toggleTitle, isRtl && styles.textRtl]}>
          {isRtl
            ? "گاہک کا رابطہ، پتہ اور پچھلے آرڈرز"
            : "Contact, delivery details and previous orders"}
        </Text>
        <Text style={styles.toggleAction}>
          {open ? (isRtl ? "چھپائیں" : "Hide") : isRtl ? "کھولیں" : "Open"}
        </Text>
      </Pressable>

      {open && (
        <View style={styles.bodyWrap}>
          <Text style={[styles.sub, isRtl && styles.textRtl]}>
            {isRtl
              ? "یہاں گاہک کی تفصیل چیک کریں۔ پروفائل سرور پر خفیہ (انکرپٹڈ) ہوتا ہے اور سیلز ماڈل پرامپٹ میں شامل نہیں ہوتا۔ محفوظ کرنے سے ادائیگی یا ڈسپیچ منظور نہیں ہوتا۔"
              : "Review customer-provided details here. Profiles are encrypted by the server and excluded from sales-model prompts. Saving does not verify payment or approve dispatch."}
          </Text>

          {profile.isLoading ? <ActivityIndicator color={colors.ink} /> : null}

          {profile.data && (
            <CheckoutForm
              key={`${customerId}-${profile.data.version}`}
              customer={profile.data}
              saved={() => void profile.refetch()}
            />
          )}

          {profile.error && (
            <View style={styles.errorBox}>
              <Text
                accessibilityRole="alert"
                style={[styles.errorText, isRtl && styles.textRtl]}
              >
                {isRtl
                  ? "گاہک کی تفصیل لوڈ نہیں ہو سکی۔ دوبارہ کوشش کریں۔"
                  : "Contact details could not be loaded. Refresh the conversation and retry."}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void profile.refetch()}
                style={styles.retryBtn}
              >
                <Text style={styles.retryText}>
                  {isRtl ? "دوبارہ لوڈ کریں" : "Retry"}
                </Text>
              </Pressable>
            </View>
          )}

          <Text style={[styles.subHeading, isRtl && styles.textRtl]}>
            {isRtl ? "پچھلے آرڈرز" : "Previous orders"}
          </Text>

          {orders.isLoading ? (
            <ActivityIndicator color={colors.ink} />
          ) : orders.data && orders.data.length === 0 ? (
            <Text style={[styles.sub, isRtl && styles.textRtl]}>
              {isRtl
                ? "اس گاہک کا ابھی کوئی پچھلا آرڈر نہیں۔"
                : "No previous orders recorded for this customer."}
            </Text>
          ) : (
            orders.data?.map((order) => (
              <Pressable
                key={order.id}
                accessibilityRole="link"
                style={[styles.orderRow, isRtl && styles.rowRtl]}
                onPress={() =>
                  router.push(`/order/${encodeURIComponent(order.id)}`)
                }
              >
                <Text style={styles.orderRowText}>
                  {formatOrderCode(order.id)} ·{" "}
                  {formatOrderStatusLabel(order.status)} ·{" "}
                  {formatPaymentStatusShort(order.payment_status)}
                </Text>
              </Pressable>
            ))
          )}
        </View>
      )}
    </View>
  );
}

function CheckoutForm({
  customer,
  saved,
}: {
  customer: CustomerView;
  saved: () => void;
}) {
  const { apiClient, isOffline } = useSession();
  const { isRtl, copy } = useI18n();
  const [name, setName] = useState(customer.name);
  const [phone, setPhone] = useState(customer.phone);
  const [address, setAddress] = useState(customer.address);
  const [preferences, setPreferences] = useState(customer.preferences);
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState<CustomerUpdateRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [savedNotice, setSavedNotice] = useState(false);

  async function save() {
    if (
      busy ||
      isOffline ||
      (!pending &&
        (!confirmed || !name.trim() || !phone.trim() || !address.trim()))
    )
      return;
    const payload: CustomerUpdateRequest = pending ?? {
      expected_version: customer.version,
      name: name.trim(),
      phone: phone.trim(),
      address: address.trim(),
      preferences: preferences.trim(),
      language:
        customer.language === "ur" || customer.language === "roman_ur"
          ? customer.language
          : "en",
    };
    setBusy(true);
    setPending(payload);
    setError("");
    setSavedNotice(false);
    try {
      await apiClient.upsertCustomer(customer.id, payload);
      setPending(null);
      setSavedNotice(true);
      saved();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Contact update unavailable.",
      );
      if (
        cause instanceof ApiError &&
        cause.status > 0 &&
        cause.status < 500 &&
        ![408, 429].includes(cause.status)
      )
        setPending(null);
    } finally {
      setBusy(false);
    }
  }

  const editable = !busy && !pending;
  const saveDisabled =
    busy ||
    isOffline ||
    (!pending &&
      (!confirmed || !name.trim() || !phone.trim() || !address.trim()));

  return (
    <View style={styles.formWrap}>
      <TextInput
        accessibilityLabel={copy("Customer name")}
        placeholder={isRtl ? "گاہک کا نام" : "Customer name"}
        placeholderTextColor={colors.textMuted}
        style={[styles.input, isRtl && styles.textRtl]}
        value={name}
        onChangeText={setName}
        editable={editable}
        maxLength={120}
        autoComplete="off"
      />
      <TextInput
        accessibilityLabel={copy("Customer phone")}
        placeholder={isRtl ? "فون نمبر" : "Phone"}
        placeholderTextColor={colors.textMuted}
        style={[styles.input, isRtl && styles.textRtl]}
        value={phone}
        onChangeText={setPhone}
        editable={editable}
        maxLength={40}
        keyboardType="phone-pad"
        autoComplete="off"
      />
      <TextInput
        accessibilityLabel={copy("Delivery address")}
        placeholder={isRtl ? "ڈیلیوری کا پتہ" : "Delivery address"}
        placeholderTextColor={colors.textMuted}
        style={[styles.input, isRtl && styles.textRtl]}
        value={address}
        onChangeText={setAddress}
        editable={editable}
        maxLength={500}
        multiline
        autoComplete="off"
      />
      <TextInput
        accessibilityLabel={copy("Customer preferences")}
        placeholder={isRtl ? "ترجیحات (اختیاری)" : "Preferences"}
        placeholderTextColor={colors.textMuted}
        style={[styles.input, isRtl && styles.textRtl]}
        value={preferences}
        onChangeText={setPreferences}
        editable={editable}
        maxLength={1000}
        multiline
      />
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: confirmed }}
        disabled={!editable}
        style={styles.checkRow}
        onPress={() => setConfirmed((value) => !value)}
      >
        <Text style={[styles.checkText, isRtl && styles.textRtl]}>
          {confirmed ? "✓ " : "□ "}
          {isRtl
            ? "میں نے گاہک سے ان تفصیلات کی تصدیق کر لی ہے۔"
            : "I reviewed these details with the customer."}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        disabled={saveDisabled}
        onPress={() => void save()}
        style={[styles.primaryBtn, saveDisabled && styles.disabled]}
      >
        <Text style={styles.primaryBtnText}>
          {pending
            ? isRtl
              ? "وہی پروفائل اپ ڈیٹ دوبارہ بھیجیں"
              : "Retry exact profile update"
            : isRtl
              ? "تصدیق شدہ رابطہ تفصیل محفوظ کریں"
              : "Save reviewed contact details"}
        </Text>
      </Pressable>
      {savedNotice ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.savedText, isRtl && styles.textRtl]}
        >
          {isRtl
            ? "رابطہ تفصیل محفوظ ہو گئی۔"
            : "Reviewed contact details saved."}
        </Text>
      ) : null}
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
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  toggleBtn: {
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
  toggleTitle: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.textPrimary,
    flex: 1,
  },
  toggleAction: {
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
  subHeading: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.textPrimary,
    marginTop: 4,
  },
  formWrap: {
    gap: spacing.xs,
  },
  input: {
    minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 10,
    color: colors.textPrimary,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    ...typography.body,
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
  orderRow: {
    minHeight: touchTarget.minHeight,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: "center",
  },
  orderRowText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: "600",
  },
  errorBox: {
    gap: 6,
  },
  errorText: {
    ...typography.caption,
    color: colors.red,
  },
  retryBtn: {
    minHeight: touchTarget.minHeight,
    alignSelf: "flex-start",
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
  },
  retryText: {
    ...typography.caption,
    fontWeight: "700",
    color: colors.accentBlue,
  },
  savedText: {
    ...typography.caption,
    color: colors.emerald,
    fontWeight: "600",
  },
  disabled: {
    opacity: 0.45,
  },
});
