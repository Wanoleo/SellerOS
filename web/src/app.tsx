import { TranslatedText } from "./components/translated-text";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { StartupLoader } from "./components/startup-loader";
import { MouseTrail } from "./components/mouse-trail";
import { LanguageProvider } from "./lib/i18n";
import { SessionProvider, useSession } from "./lib/session";
import { Layout } from "./components/layout";
import { Login } from "./pages/login";
import { Today } from "./pages/today";
import { Orders } from "./pages/orders";
import { OrderDetail } from "./pages/order-detail";
import { Conversations } from "./pages/conversations";
import { Inventory } from "./pages/inventory";
import { Statements } from "./pages/statements";
import { NewOrder } from "./pages/new-order";
import { Customers } from "./pages/customers";
import { Jobs } from "./pages/jobs";
import { Drafts } from "./pages/drafts";
import { EvidenceExplorer } from "./pages/evidence";
import { Settings } from "./pages/settings";
import { Activity, Copilot, Help } from "./pages/workspace";

function Workspace() {
  const { session } = useSession();
  if (!session) return <Login />;
  return (
    <Routes key={`${session.uid}:${session.seller}`}>
      <Route element={<Layout />}>
        <Route index element={<Today />} />
        <Route path="orders" element={<Orders />} />
        <Route path="orders/new" element={<NewOrder />} />
        <Route path="orders/:id" element={<OrderDetail />} />
        <Route path="payments" element={<Orders payments />} />
        <Route path="conversations" element={<Conversations />} />
        <Route path="conversations/:id" element={<Conversations />} />
        <Route path="inventory" element={<Inventory />} />
        <Route path="customers" element={<Customers />} />
        <Route path="jobs" element={<Jobs />} />
        <Route path="drafts" element={<Drafts />} />
        <Route path="evidence" element={<EvidenceExplorer />} />
        <Route path="activity" element={<Activity />} />
        <Route path="settings" element={<Settings />} />
        <Route path="statements" element={<Statements />} />
        <Route path="copilot" element={<Copilot />} />
        <Route path="help" element={<Help />} />
        <Route
          path="*"
          element={
            <div className="page">
              <h1>
                <TranslatedText text={"Page not found"} />
              </h1>
              <Link to="/">
                <TranslatedText text={"Back to workspace"} />
              </Link>
            </div>
          }
        />
      </Route>
    </Routes>
  );
}
export default function App() {
  return (
    <LanguageProvider>
      <SessionProvider>
        <BrowserRouter>
          <Workspace />
          <MouseTrail />
          <StartupLoader />
        </BrowserRouter>
      </SessionProvider>
    </LanguageProvider>
  );
}
