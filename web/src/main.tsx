import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./app";
import "./styles.css";
import "./reference.css";
import "./theme.css";
import "./clarity.css";
import "./studio.css";
import "./signin.css";
import "./brand.css";
import { applyTheme, preferredTheme } from "./lib/theme";

applyTheme(preferredTheme());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
