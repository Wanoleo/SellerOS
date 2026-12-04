import { TranslatedText } from "./translated-text";
import { BrandMark } from "./brand";
import { useEffect, useState, type FormEvent } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  Activity,
  Box,
  CircleHelp,
  FileText,
  Globe2,
  LayoutGrid,
  Layers,
  ListTodo,
  LogOut,
  Menu,
  MessageCircle,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Store,
  Users,
  X,
} from "lucide-react";
import { useLanguage } from "../lib/i18n";
import { useSession } from "../lib/session";
import { Button } from "./ui/button";
import { errorMessage } from "../lib/api";
import { ThemeToggle } from "./theme-toggle";

const navigation = [
  { to: "/", label: "Today", icon: LayoutGrid },
  { to: "/orders", label: "Orders", icon: Box },
  { to: "/customers", label: "Customers", icon: Users },
  { to: "/inventory", label: "Inventory", icon: Layers },
  { to: "/payments", label: "Payments", icon: ShieldCheck },
  { to: "/conversations", label: "Conversations", icon: MessageCircle },
  { to: "/activity", label: "Activity", icon: Activity },
];
const workspaceLinks = [
  { to: "/statements", label: "Bank records", icon: FileText },
  { to: "/drafts", label: "Customer follow-ups", icon: MessageCircle },
  { to: "/evidence", label: "Evidence explorer", icon: ShieldCheck },
  { to: "/jobs", label: "Tasks", icon: ListTodo },
  { to: "/copilot", label: "Ask SellerOS", icon: Sparkles },
];

export function Layout() {
  const location = useLocation();
  const { session, end, jobs } = useSession();
  const { t, locale, toggle } = useLanguage();
  const navigate = useNavigate();
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState("");
  const [offline, setOffline] = useState(!navigator.onLine);
  const [error, setError] = useState("");
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    setMenu(false);
  }, [location.pathname]);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(false);
    };
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      window.removeEventListener("keydown", escape);
    };
  }, []);
  async function leave() {
    try {
      await end();
      navigate("/", { replace: true });
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  function findOrders(event: FormEvent) {
    event.preventDefault();
    navigate(`/orders?${new URLSearchParams({ q: search.trim() })}`);
  }
  const navItems = (items: typeof navigation) =>
    items.map(({ to, label, icon: Icon }) => (
      <NavLink key={to} end={to === "/"} to={to} onClick={() => setMenu(false)}>
        <Icon size={15} strokeWidth={1.7} />
        <span>{t(label)}</span>
        {to === "/jobs" && jobs.length > 0 && (
          <small className="nav-count">{jobs.length}</small>
        )}
      </NavLink>
    ));
  return (
    <div className="app-shell crm-shell">
      <a className="skip-link" href="#main">
        <TranslatedText text={"Skip to content"} />
      </a>
      {menu && (
        <button
          className="sidebar-scrim"
          aria-label={t("Close navigation")}
          onClick={() => setMenu(false)}
        />
      )}
      <aside
        id="workspace-navigation"
        className={`crm-sidebar ${menu ? "is-open" : ""}`}
      >
        <div className="sidebar-brand">
          <Link to="/" className="brand" aria-label={t("SellerOS home")}>
            <span className="brand-mark">
              <BrandMark size={34} />
            </span>
            <span>
              Seller
              <span className="brand-os">OS</span>
            </span>
          </Link>
          <button
            className="sidebar-close"
            aria-label={t("Close navigation")}
            onClick={() => setMenu(false)}
          >
            <X size={17} />
          </button>
        </div>
        <div className="workspace-card">
          <span className="workspace-icon">
            <Store size={18} />
          </span>
          <div>
            <strong>{session?.preview ? "Amina's Bakery" : "Your shop"}</strong>
            <span>{session?.preview ? "Design preview" : session?.seller}</span>
          </div>
        </div>
        <nav className="sidebar-nav" aria-label={t("Main navigation")}>
          {navItems(navigation)}
        </nav>
        <p className="sidebar-caption">
          <TranslatedText text={"WORKSPACE"} />
        </p>
        <nav className="sidebar-nav" aria-label={t("Workspace navigation")}>
          {navItems(workspaceLinks)}
        </nav>
        <div className="sidebar-bottom">
          <Link to="/settings">
            <Settings2 size={15} />
            {t("Settings")}
          </Link>
          <Link to="/help">
            <CircleHelp size={15} />
            <TranslatedText text={"Help & setup"} />
          </Link>
          <div className="sidebar-signature">
            <span className="signature-diamond" />
            <span>
              <TranslatedText text={"Made for everyday sellers."} />
            </span>
          </div>
        </div>
      </aside>
      <div className="crm-workspace">
        <header className="crm-topbar">
          <Button
            variant="ghost"
            size="icon"
            className="crm-menu-toggle"
            aria-label={t(menu ? "Close navigation" : "Open navigation")}
            aria-controls="workspace-navigation"
            aria-expanded={menu}
            onClick={() => setMenu((value) => !value)}
          >
            <Menu size={18} />
          </Button>
          <form role="search" onSubmit={findOrders} className="global-search">
            <Search size={14} />
            <label className="sr-only" htmlFor="workspace-search">
              <TranslatedText text={"Search orders"} />
            </label>
            <input
              id="workspace-search"
              placeholder={t("Search orders…")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <kbd>↵</kbd>
          </form>
          <div className="crm-header-actions">
            <ThemeToggle />
            <Button
              variant="ghost"
              size="small"
              onClick={toggle}
              aria-label={
                locale === "en"
                  ? "اردو — Switch to Urdu"
                  : "EN — Switch to English"
              }
            >
              <Globe2 size={15} />
              <span>{locale === "en" ? "اردو" : "EN"}</span>
            </Button>
            <Link
              to="/help"
              className="header-action"
              aria-label={t("Help & setup")}
            >
              <CircleHelp size={16} />
            </Link>
            <Link
              to="/jobs"
              className="header-action"
              aria-label={t("Task progress")}
            >
              <ListTodo size={16} />
              {jobs.length > 0 && <span className="task-dot" />}
            </Link>
            <div className="header-profile">
              <span className="profile-avatar">
                {session?.preview ? "A" : "S"}
              </span>
              <div>
                <strong>{session?.preview ? "Amina" : "Your account"}</strong>
                <span>
                  {session?.preview ? "Demo workspace" : "Seller workspace"}
                </span>
              </div>
            </div>
            <button
              className="header-action signout-control"
              aria-label={t("Sign out")}
              title={t("Sign out")}
              onClick={leave}
            >
              <LogOut size={15} />
            </button>
          </div>
        </header>
        <div className="workspace-strip crm-context">
          <span>{session?.seller}</span>
          <span>
            <span>
              {t(
                session?.preview ? "Synthetic preview" : "Connected workspace",
              )}
            </span>
            <i />
            <TranslatedText text={"Delivery & messaging simulated"} />
          </span>
        </div>
        {offline && (
          <div role="status" className="offline-banner">
            {t("Offline — actions are unavailable.")}
          </div>
        )}
        {error && (
          <div role="alert" className="error-panel">
            {error}
          </div>
        )}
        <main id="main" tabIndex={-1}>
          <Outlet />
        </main>
        <footer className="crm-footer">
          <span>
            <TranslatedText text={"SellerOS · Evidence before action."} />
          </span>
          <span>
            <TranslatedText
              text={"Courier and channel actions are simulated."}
            />
          </span>
        </footer>
      </div>
    </div>
  );
}
