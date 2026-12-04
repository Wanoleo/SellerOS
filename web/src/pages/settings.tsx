import { DemoWorkbench } from "../components/demo-workbench";
import { AccountControls } from "../components/account-controls";
import { TranslatedText } from "../components/translated-text";
import { useState, type FormEvent } from "react";
import type {
  BusinessSettings,
  SettingsRequest,
  ReservationSettingsView,
} from "../lib/contracts";
import { useResource } from "../lib/resource";
import { useSession } from "../lib/session";
import { useOnline } from "../lib/online";
import { errorMessage } from "../lib/api";
import { PageHeader, ResourceState } from "../components/common";
import { Button } from "../components/ui/button";
import { useLanguage } from "../lib/i18n";

const defaults: BusinessSettings = {
  version: 1,
  language: "en",
  match_window_seconds: 86400,
  max_discount_bps: 0,
  phash_distance: 4,
  restock_days: 7,
};
const reservationDefaults: ReservationSettingsView = {
  reservation_ttl_seconds: 21600,
  version: 1,
};
function SettingsForm({
  value,
  refresh,
}: {
  value: BusinessSettings;
  refresh: () => void;
}) {
  const { session } = useSession();
  const { t } = useLanguage();
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.api || busy || !online) return;
    const form = new FormData(event.currentTarget);
    const language = String(form.get("language")) as "en" | "ur" | "roman_ur";
    const payload: SettingsRequest = {
      expected_version: value.version ?? 1,
      language,
      match_window_seconds: Number(form.get("match_window_seconds")),
      max_discount_bps: Number(form.get("max_discount_bps")),
      phash_distance: Number(form.get("phash_distance")),
      restock_days: Number(form.get("restock_days")),
      dispatch_approval_role: String(form.get("dispatch_approval_role")) as
        "owner_only" | "owner_or_staff",
      outbound_approval_role: String(form.get("outbound_approval_role")) as
        "owner_only" | "owner_or_staff",
    };
    if (
      !Object.entries(payload).every(
        ([, v]) => typeof v !== "number" || Number.isSafeInteger(v),
      )
    ) {
      setError(t("Policy values must be whole numbers."));
      return;
    }
    setBusy(true);
    setError("");
    try {
      await session.api.request("/settings/business", {
        method: "PUT",
        body: payload,
      });
      setSuccess(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  if (success)
    return (
      <div className="success-banner" role="status">
        {t("Policy saved by the server.")}{" "}
        <Button variant="outline" onClick={refresh}>
          {t("Load current policy")}
        </Button>
      </div>
    );
  return (
    <form className="form-stack" onSubmit={submit}>
      {(["dispatch_approval_role", "outbound_approval_role"] as const).map(
        (name) => (
          <label key={name}>
            {name === "dispatch_approval_role"
              ? t("Dispatch approval")
              : t("Outbound message approval")}
            <select name={name} defaultValue={value[name] ?? "owner_or_staff"}>
              <option value="owner_only">{t("Owner only")}</option>
              <option value="owner_or_staff">{t("Owner or staff")}</option>
            </select>
          </label>
        ),
      )}
      <label>
        {t("Default conversation language")}
        <select name="language" defaultValue={value.language}>
          <option value="en">
            <TranslatedText text={"English"} />
          </option>
          <option value="ur">
            <TranslatedText text={"Urdu"} />
          </option>
          <option value="roman_ur">
            <TranslatedText text={"Roman Urdu"} />
          </option>
        </select>
      </label>
      {(
        [
          [
            "match_window_seconds",
            "Merchant match window (seconds)",
            60,
            86400,
          ],
          [
            "max_discount_bps",
            "Maximum discount (basis points; 100 = 1%)",
            0,
            10000,
          ],
          ["phash_distance", "Advisory image hash distance", 0, 8],
          ["restock_days", "Restock horizon (days)", 1, 30],
        ] as const
      ).map(([name, label, min, max]) => (
        <label key={name}>
          {t(label)}
          <input
            required
            type="number"
            step={1}
            name={name}
            min={min}
            max={max}
            defaultValue={value[name]}
          />
        </label>
      ))}
      <p className="muted">
        {t("Version")} {value.version}.{" "}
        {t(
          "Amounts must still match exactly. These settings do not bypass payment verification or human approval.",
        )}
      </p>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <label className="checkbox-label">
        <input type="checkbox" required />
        {t("Apply these policies to this seller workspace.")}
      </label>
      <Button disabled={busy || !online || !!session?.preview}>
        {busy ? t("Saving…") : t("Save business policy")}
      </Button>
    </form>
  );
}
export function Settings() {
  const { t } = useLanguage();
  const result = useResource<BusinessSettings>("/settings/business", defaults);
  return (
    <div className="page narrow-page">
      <PageHeader
        title={t("Settings")}
        subtitle="Owner-authorized business policies."
      />
      <section className="surface detail-section">
        <h2>{t("Business policy")}</h2>
        <p className="muted">
          {t(
            "Current owner membership is required. A stale version is rejected by the server.",
          )}
        </p>
        <ResourceState
          loading={result.loading}
          error={result.error}
          retry={result.refresh}
        >
          {result.data && (
            <SettingsForm
              key={result.data.version}
              value={result.data}
              refresh={result.refresh}
            />
          )}
        </ResourceState>
      </section>
      <ReservationPolicy />
      <AccountControls />
      <DemoWorkbench />
    </div>
  );
}

function ReservationPolicy() {
  const { t } = useLanguage();
  const current = useResource<ReservationSettingsView>(
    "/settings",
    reservationDefaults,
  );
  const { session } = useSession();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.api || !current.data || busy) return;
    const form = new FormData(event.currentTarget);
    const ttl = form.get("enabled") ? Number(form.get("ttl")) : null;
    if (
      ttl !== null &&
      (!Number.isSafeInteger(ttl) || ttl < 60 || ttl > 604800)
    ) {
      setError(t("Choose 60 to 604800 seconds."));
      return;
    }
    setBusy(true);
    setError("");
    try {
      await session.api.request("/settings", {
        method: "POST",
        body: {
          expected_version: current.data.version,
          reservation_ttl_seconds: ttl,
        },
      });
      current.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="surface detail-section">
      <h2>{t("Unpaid stock reservation expiry")}</h2>
      <ResourceState
        loading={current.loading}
        error={current.error}
        retry={current.refresh}
      >
        {current.data && (
          <form
            key={current.data.version}
            onSubmit={save}
            className="form-stack"
          >
            <label>
              <input
                name="enabled"
                type="checkbox"
                defaultChecked={current.data.reservation_ttl_seconds !== null}
              />{" "}
              {t("Enable unpaid reservation expiry")}
            </label>
            <label>
              {t("Reservation lifetime (seconds)")}
              <input
                name="ttl"
                type="number"
                min={60}
                max={604800}
                step={1}
                defaultValue={current.data.reservation_ttl_seconds ?? 21600}
              />
            </label>
            <label>
              <input type="checkbox" required />{" "}
              {t("Confirm this seller policy change")}
            </label>
            <Button disabled={busy || !!session?.preview}>
              {t("Save reservation policy")}
            </Button>
          </form>
        )}
      </ResourceState>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
