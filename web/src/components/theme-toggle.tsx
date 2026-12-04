import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { applyTheme, preferredTheme } from "../lib/theme";
import { Button } from "./ui/button";

export function ThemeToggle() {
  const [theme, setTheme] = useState(preferredTheme);
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);
  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try {
      localStorage.setItem("selleros-theme", next);
    } catch {
      /* Keep the toggle usable without storage. */
    }
  }
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggle}
      aria-label={
        theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
      }
      title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
    >
      {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
    </Button>
  );
}
