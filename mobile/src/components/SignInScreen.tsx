import { TranslatedText } from "./TranslatedText";
import React, { useState } from "react";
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
import { useI18n } from "../i18n/context";
import { useSession } from "../state/sessionContext";
import { colors, typography } from "../theme/tokens";
import { AppIcon } from "./AppIcon";
import { BrandMark } from "./BrandMark";

export function SignInScreen() {
  const { t, isRtl, toggleLocale, locale, copy } = useI18n();
  const { authStatus, sellerId, apiBaseUrl, signIn, enterPreviewMode } =
    useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sellerInput, setSellerInput] = useState(
    sellerId.startsWith("preview") ? "" : sellerId,
  );
  const [apiUrlInput, setApiUrlInput] = useState(apiBaseUrl);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const en = locale === "en";
  const handleSignIn = async () => {
    if (submitting) return;
    setError(null);
    if (!email.trim() || !password || !sellerInput.trim()) {
      setError(
        en
          ? "Enter your email, password and workspace ID."
          : "ای میل، پاس ورڈ اور ورک اسپیس آئی ڈی درج کریں۔",
      );
      return;
    }
    setSubmitting(true);
    try {
      await signIn({
        email,
        password,
        sellerId: sellerInput,
        apiBaseUrl: __DEV__ ? apiUrlInput : apiBaseUrl,
      });
    } catch {
      setError(
        en
          ? "Could not sign in. Check your account, workspace ID and connection."
          : "سائن ان نہیں ہو سکا۔ اکاؤنٹ، ورک اسپیس آئی ڈی اور انٹرنیٹ چیک کریں۔",
      );
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.top, isRtl && styles.rowRtl]}>
            <View style={[styles.brandRow, isRtl && styles.rowRtl]}>
              <BrandMark size={34} />
              <Text style={styles.brand}>
                <TranslatedText text={"SellerOS"} />
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={en ? "Switch to Urdu" : "Switch to English"}
              onPress={toggleLocale}
              style={styles.language}
            >
              <AppIcon name="globe" size={15} color={colors.textSecondary} />
              <Text style={styles.small}>{en ? "اردو" : "EN"}</Text>
            </Pressable>
          </View>
          <View style={styles.hero}>
            <View style={styles.heroTop}>
              <BrandMark size={54} />
              <View style={styles.trustChip}>
                <AppIcon name="shield-check" size={12} color="#FFB480" />
                <Text style={styles.trustText}>
                  {en ? "EVIDENCE BEFORE ACTION" : "عمل سے پہلے ثبوت"}
                </Text>
              </View>
            </View>
            <Text style={[styles.heroTitle, isRtl && styles.textRtl]}>
              {en
                ? "Your business.\nA clearer next move."
                : "آپ کا کاروبار۔\nاگلا قدم، واضح۔"}
            </Text>
            <Text style={[styles.heroSub, isRtl && styles.textRtl]}>
              {en
                ? "Orders, conversations and payment reviews. Together."
                : "آرڈرز، گفتگو اور ادائیگیوں کا جائزہ، ایک جگہ۔"}
            </Text>
          </View>
          <View style={styles.form}>
            <View style={{ gap: 7 }}>
              <Text style={[styles.eyebrow, isRtl && styles.textRtl]}>
                {en ? "WELCOME BACK" : "خوش آمدید"}
              </Text>
              <Text style={[styles.title, isRtl && styles.textRtl]}>
                {en
                  ? "Sign in to your workspace"
                  : "اپنے ورک اسپیس میں سائن ان کریں"}
              </Text>
              <Text style={[styles.description, isRtl && styles.textRtl]}>
                {en
                  ? "Pick up where you left off."
                  : "اپنا کام وہیں سے جاری رکھیں۔"}
              </Text>
            </View>
            {authStatus === "session_expired" && (
              <Text accessibilityRole="alert" style={styles.error}>
                {t.sessionExpiredBody}
              </Text>
            )}
            <View style={styles.field}>
              <Text style={[styles.label, isRtl && styles.textRtl]}>
                {t.emailLabel}
              </Text>
              <TextInput
                accessibilityLabel={t.emailLabel}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                autoComplete="email"
                textContentType="username"
                placeholder={copy("you@business.com")}
                placeholderTextColor={colors.textMuted}
                style={styles.input}
                editable={!submitting}
              />
            </View>
            <View style={styles.field}>
              <Text style={[styles.label, isRtl && styles.textRtl]}>
                {t.passwordLabel}
              </Text>
              <View style={styles.passwordRow}>
                <TextInput
                  accessibilityLabel={t.passwordLabel}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoComplete="current-password"
                  textContentType="password"
                  placeholder={
                    en ? "Enter your password" : "اپنا پاس ورڈ درج کریں"
                  }
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { flex: 1, borderWidth: 0 }]}
                  editable={!submitting}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    showPassword ? "Hide password" : "Show password"
                  }
                  onPress={() => setShowPassword(!showPassword)}
                  style={styles.iconButton}
                >
                  <AppIcon
                    name={showPassword ? "eye-off" : "eye"}
                    size={17}
                    color={colors.textSecondary}
                  />
                </Pressable>
              </View>
            </View>
            <View style={styles.field}>
              <Text style={[styles.label, isRtl && styles.textRtl]}>
                {t.sellerIdLabel}
              </Text>
              <TextInput
                accessibilityLabel={t.sellerIdLabel}
                value={sellerInput}
                onChangeText={setSellerInput}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder={copy("your-shop-id")}
                placeholderTextColor={colors.textMuted}
                style={styles.input}
                editable={!submitting}
              />
              <Text style={[styles.hint, isRtl && styles.textRtl]}>
                {en
                  ? "Use the workspace ID provided by your shop owner."
                  : "اپنی دکان کے مالک کا فراہم کردہ آئی ڈی استعمال کریں۔"}
              </Text>
            </View>
            {!!error && (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            )}
            <Pressable
              onPress={() => void handleSignIn()}
              disabled={submitting}
              accessibilityRole="button"
              style={[styles.primary, submitting && { opacity: 0.6 }]}
            >
              {submitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Text style={styles.primaryText}>{t.signInCta}</Text>
                  <AppIcon
                    name={isRtl ? "arrow-left" : "arrow-right"}
                    size={16}
                    color="#fff"
                  />
                </>
              )}
            </Pressable>
            {__DEV__ && (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: advanced }}
                  onPress={() => setAdvanced(!advanced)}
                  style={styles.advanced}
                >
                  <Text style={styles.hint}>
                    <TranslatedText text={"Developer connection settings"} />
                  </Text>
                </Pressable>
                {advanced && (
                  <TextInput
                    accessibilityLabel={copy("API URL")}
                    value={apiUrlInput}
                    onChangeText={setApiUrlInput}
                    autoCapitalize="none"
                    keyboardType="url"
                    style={styles.input}
                  />
                )}
              </>
            )}
            <View style={styles.preview}>
              <Text style={styles.description}>
                {en
                  ? "Want a look around first?"
                  : "پہلے ایک نظر دیکھنا چاہتے ہیں؟"}
              </Text>
              <Pressable
                accessibilityRole="button"
                disabled={submitting}
                onPress={() => void enterPreviewMode()}
                style={styles.previewButton}
              >
                <Text style={styles.previewText}>{t.continuePreviewCta}</Text>
              </Pressable>
              <Text style={styles.hint}>
                {en
                  ? "Preview uses synthetic data only."
                  : "پری ویو میں صرف فرضی ڈیٹا ہے۔"}
              </Text>
            </View>
            <View style={styles.security}>
              <AppIcon name="lock" size={12} color={colors.textSecondary} />
              <Text style={styles.hint}>
                {en
                  ? "Your session stays private. Dispatch always needs approval."
                  : "آپ کا سیشن نجی ہے۔ ترسیل کے لیے ہمیشہ منظوری درکار ہے۔"}
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  container: { padding: 22, gap: 25, paddingBottom: 36 },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  rowRtl: { flexDirection: "row-reverse" },
  textRtl: { textAlign: "right" },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  brand: {
    fontSize: 20,
    fontWeight: "700",
    color: colors.ink,
    letterSpacing: -0.6,
  },
  language: {
    minWidth: 56,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  small: { ...typography.caption, color: colors.textSecondary },
  hero: { backgroundColor: "#142329", borderRadius: 22, padding: 22, gap: 17 },
  heroTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  trustChip: { flexDirection: "row", gap: 5, alignItems: "center" },
  trustText: {
    fontSize: 8,
    fontWeight: "600",
    letterSpacing: 0.6,
    color: "#C0CCD1",
  },
  heroTitle: {
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.7,
    fontWeight: "600",
    color: "#FFF",
  },
  heroSub: {
    ...typography.caption,
    lineHeight: 18,
    color: "#BCC9CF",
    maxWidth: 260,
  },
  form: { gap: 19 },
  eyebrow: {
    fontSize: 9,
    letterSpacing: 1.5,
    color: colors.textSecondary,
    fontWeight: "600",
  },
  title: {
    fontSize: 21,
    lineHeight: 27,
    fontWeight: "700",
    letterSpacing: -0.6,
    color: colors.ink,
  },
  description: {
    ...typography.caption,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  field: { gap: 8 },
  label: { ...typography.caption, fontWeight: "600", color: colors.ink },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 13,
    ...typography.body,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
  passwordRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
  },
  iconButton: {
    minWidth: 44,
    minHeight: 46,
    justifyContent: "center",
    alignItems: "center",
  },
  hint: {
    ...typography.micro,
    color: colors.textSecondary,
    lineHeight: 16,
    flexShrink: 1,
  },
  error: {
    ...typography.caption,
    color: colors.red,
    backgroundColor: colors.redBg,
    padding: 12,
    borderRadius: 10,
  },
  primary: {
    backgroundColor: "#E76B24",
    minHeight: 49,
    borderRadius: 11,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
  },
  primaryText: { ...typography.bodyMedium, color: "#fff", fontWeight: "600" },
  advanced: { minHeight: 44, justifyContent: "center" },
  preview: {
    alignItems: "center",
    gap: 9,
    paddingTop: 18,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  previewButton: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  previewText: { ...typography.bodyMedium, color: "#AB430B" },
  security: {
    flexDirection: "row",
    gap: 7,
    justifyContent: "center",
    alignItems: "center",
  },
});
