export type Theme = "light" | "dark";
export function preferredTheme(): Theme {
  try {
    const saved = localStorage.getItem("selleros-theme");
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    /* Storage may be unavailable in private browsing. */
  }
  return "light";
}
export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", theme === "dark" ? "#14131b" : "#fafafa");
}
