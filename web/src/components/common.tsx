import type { ReactNode } from "react";
import {
  AlertCircle,
  Check,
  Circle,
  LoaderCircle,
  PackageOpen,
  ShieldAlert,
} from "lucide-react";
import { Button } from "./ui/button";
import { useLanguage } from "../lib/i18n";
import { errorMessage } from "../lib/api";

const labels: Record<string, string> = {
  NOT_REQUIRED: "Cash on delivery",
  AWAITING: "Awaiting payment",
  CLAIMED: "Claimed",
  VERIFIED: "Verified",
  UNVERIFIED: "Unverified",
  CONFLICT: "Conflict",
  REJECTED: "Rejected",
  DRAFT: "Draft",
  CONFIRMED: "Confirmed",
  HELD: "Held",
  READY_FOR_APPROVAL: "Ready for approval",
  APPROVED: "Approved",
  DISPATCHED: "Dispatched",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  EXPIRED: "Expired",
};
export function statusText(value: string) {
  return labels[value] ?? value;
}
export function Badge({ value }: { value: string }) {
  const { t } = useLanguage();
  const good = ["VERIFIED", "DELIVERED"].includes(value);
  const danger = value === "CONFLICT" || value === "REJECTED";
  const amber = ["HELD", "UNVERIFIED", "CLAIMED", "AWAITING"].includes(value);
  const Icon = good
    ? Check
    : danger
      ? ShieldAlert
      : amber
        ? AlertCircle
        : Circle;
  return (
    <span
      className={`badge ${good ? "badge-good" : danger ? "badge-danger" : amber ? "badge-amber" : ""}`}
    >
      <Icon size={12} aria-hidden="true" />
      {t(labels[value] ?? value)}
    </span>
  );
}
export function ResourceState({
  loading,
  error,
  retry,
  children,
}: {
  loading: boolean;
  error?: unknown;
  retry: () => void;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  if (loading)
    return (
      <div className="loading" role="status">
        <LoaderCircle className="spin" size={20} />
        {t("Loading workspace…")}
      </div>
    );
  if (error)
    return (
      <div className="error-panel" role="alert">
        <AlertCircle size={20} />
        <p>{errorMessage(error)}</p>
        <Button variant="outline" onClick={retry}>
          {t("Retry")}
        </Button>
      </div>
    );
  return children;
}
export function Empty({ text = "No records yet" }: { text?: string }) {
  const { t } = useLanguage();
  return (
    <div className="empty">
      <PackageOpen size={30} strokeWidth={1.2} />
      <p>{t(text)}</p>
    </div>
  );
}
export function Avatar({ name, size = "" }: { name: string; size?: string }) {
  return (
    <span className={`avatar ${size}`} aria-hidden="true">
      {name
        .split(/[\s-]/)
        .filter(Boolean)
        .slice(0, 2)
        .map((n) => n[0])
        .join("")
        .toUpperCase()}
    </span>
  );
}
export function PageHeader({
  title,
  subtitle,
  children,
  eyebrow = "SELLER WORKSPACE",
}: {
  title: string;
  subtitle: string;
  children?: ReactNode;
  eyebrow?: string;
}) {
  const { t } = useLanguage();
  return (
    <header className="page-heading">
      <div>
        <p className="eyebrow">{t(eyebrow)}</p>
        <h1>{t(title)}</h1>
        <p className="muted">{t(subtitle)}</p>
      </div>
      <div className="heading-actions">{children}</div>
    </header>
  );
}
export function Pagination({
  next,
  cursor,
  onChange,
}: {
  next: string | null | undefined;
  cursor: string | null;
  onChange: (cursor: string | null) => void;
}) {
  const { t } = useLanguage();
  return (
    <div className="pagination">
      {cursor && (
        <Button variant="outline" onClick={() => onChange(null)}>
          {t("First page")}
        </Button>
      )}
      {next && (
        <Button variant="outline" onClick={() => onChange(next)}>
          {t("Next page")}
        </Button>
      )}
    </div>
  );
}
