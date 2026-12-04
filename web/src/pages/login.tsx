import { TranslatedText } from "../components/translated-text";
import { BrandMark } from "../components/brand";
import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Globe2,
  LockKeyhole,
  MessageSquare,
  ShieldCheck,
} from "lucide-react";
import { login } from "../lib/auth";
import { useSession } from "../lib/session";
import { useLanguage } from "../lib/i18n";
import { Button } from "../components/ui/button";
import { ThemeToggle } from "../components/theme-toggle";

export function Login() {
  const { start, preview } = useSession();
  const { t, toggle, locale } = useLanguage();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const en = locale === "en";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const seller = String(form.get("seller")).trim();
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(seller))
        throw new Error("invalid_seller");
      const user = await login(
        String(form.get("email")),
        String(form.get("password")),
      );
      start(user, seller);
    } catch {
      setError(
        "Sign-in failed. Check your account, seller ID and Firebase configuration.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="signin-shell">
      <section className="signin-story" aria-labelledby="signin-story-title">
        <a className="signin-brand" href="/" aria-label={t("SellerOS home")}>
          <span>
            <BrandMark size={40} />
          </span>
          <TranslatedText text={"SellerOS"} />
        </a>
        <div className="signin-story-content">
          <span className="signin-eyebrow">
            <i />
            {en ? "YOUR BUSINESS. CONNECTED." : "آپ کا کاروبار، ایک جگہ۔"}
          </span>
          <h1 id="signin-story-title">
            {en ? (
              <>
                <TranslatedText text={"Good conversations."} trailing />
                <br />
                <TranslatedText text={"Clear decisions."} trailing />
                <br />
                <em>
                  <TranslatedText text={"Better business."} />
                </em>
              </>
            ) : (
              <>
                بہتر گفتگو۔
                <br />
                واضح فیصلے۔
                <br />
                <em>بہتر کاروبار۔</em>
              </>
            )}
          </h1>
          <p>
            {en
              ? "Bring your orders, payment reviews and customer conversations into one considered workspace."
              : "اپنے آرڈرز، ادائیگیوں کے جائزے اور گاہکوں کی گفتگو ایک جگہ سنبھالیں۔"}
          </p>
          <div
            className="signin-workflow"
            aria-label={
              en ? "How SellerOS works" : "سیلر او ایس کیسے کام کرتا ہے"
            }
          >
            {[
              {
                icon: MessageSquare,
                title: en ? "Start with a conversation" : "گفتگو سے آغاز کریں",
                text: en
                  ? "Turn customer requests into structured orders."
                  : "گاہک کی درخواست کو آرڈر میں تبدیل کریں۔",
              },
              {
                icon: ShieldCheck,
                title: en
                  ? "Let the evidence lead"
                  : "ثبوت کی بنیاد پر فیصلہ کریں",
                text: en
                  ? "Check payment claims against merchant records."
                  : "ادائیگی کا دعویٰ اپنے ریکارڈ سے ملائیں۔",
              },
              {
                icon: Check,
                title: en ? "Keep the final say" : "حتمی فیصلہ آپ کا",
                text: en
                  ? "Approve dispatch when you are ready."
                  : "تیار ہونے پر ترسیل کی منظوری دیں۔",
              },
            ].map(({ icon: Icon, title, text }, index) => (
              <div className="signin-step" key={index}>
                <span>
                  <Icon size={19} />
                </span>
                <div>
                  <strong>{title}</strong>
                  <small>{text}</small>
                </div>
                <b>{String(index + 1).padStart(2, "0")}</b>
              </div>
            ))}
          </div>
        </div>
        <div className="signin-story-footer">
          <ShieldCheck size={16} />
          <span>
            {en ? "Evidence before action. Always." : "ہر عمل سے پہلے ثبوت۔"}
          </span>
          <span className="signin-footer-line" />
        </div>
      </section>
      <section className="signin-side">
        <div className="signin-tools">
          <ThemeToggle />
          <Button
            variant="ghost"
            onClick={toggle}
            aria-label={en ? "Switch to Urdu" : "Switch to English"}
          >
            <Globe2 size={16} />
            {en ? "اردو" : "English"}
          </Button>
        </div>
        <div className="signin-form-card">
          <span className="signin-lock">
            <LockKeyhole size={21} />
          </span>
          <p className="signin-form-eyebrow">
            {en ? "WELCOME BACK" : "خوش آمدید"}
          </p>
          <h2>{t("Sign in to your workspace")}</h2>
          <p className="signin-description">
            {en
              ? "Pick up where you left off. Your workspace is ready."
              : "اپنے کام کو وہیں سے جاری رکھیں جہاں چھوڑا تھا۔"}
          </p>
          <form onSubmit={submit} className="form-stack">
            <label>
              {t("Email")}
              <input
                autoComplete="username"
                name="email"
                type="email"
                placeholder={t("you@business.com")}
                required
              />
            </label>
            <label>
              {t("Password")}
              <span className="signin-password">
                <input
                  autoComplete="current-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  placeholder={
                    en ? "Enter your password" : "اپنا پاس ورڈ درج کریں"
                  }
                  required
                />
                <button
                  type="button"
                  className="signin-password-toggle"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </label>
            <label>
              {t("Seller ID")}
              <input
                name="seller"
                required
                defaultValue={import.meta.env.DEV ? "demo-bakery" : ""}
                autoComplete="off"
                maxLength={128}
                placeholder={t("your-shop-id")}
              />
              <small className="signin-field-hint">
                {en
                  ? "The workspace ID provided by your shop owner."
                  : "آپ کے دکان کے مالک کا فراہم کردہ ورک اسپیس آئی ڈی۔"}
              </small>
            </label>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <Button disabled={busy} type="submit">
              {t(busy ? "Submitting…" : "Sign in")}
              {!busy && <ArrowRight size={16} />}
            </Button>
          </form>
          {import.meta.env.DEV && (
            <div className="preview-entry">
              <span>
                {en
                  ? "Want a look around first?"
                  : "پہلے ایک نظر دیکھنا چاہتے ہیں؟"}
              </span>
              <Button variant="outline" onClick={preview}>
                {t("Explore the design")}
              </Button>
              <small>
                <TranslatedText
                  text={"Synthetic data · read-only · development only"}
                />
              </small>
            </div>
          )}
          <p className="signin-security">
            <ShieldCheck size={14} />
            <span>
              {en
                ? "Sessions stay in memory. Refreshing signs you out."
                : "سیشن میموری میں رہتا ہے۔ صفحہ ریفریش کرنے سے سائن آؤٹ ہو جائیں گے۔"}
            </span>
          </p>
        </div>
        <div className="signin-side-footer">
          <TranslatedText text={"SellerOS"} trailing />
          <span>·</span>{" "}
          {en ? "Built for everyday sellers" : "آپ کے روزمرہ کاروبار کے لیے"}
        </div>
      </section>
    </div>
  );
}
