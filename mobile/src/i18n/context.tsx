import React, { createContext, useContext, useMemo, useState } from "react";
import { Locale, TranslationDict, translations } from "./translations";
import { workspaceUrdu } from "./workspaceCopy";
import { translateUi } from "../../../shared/urdu";

interface I18nContextValue {
  locale: Locale;
  isRtl: boolean;
  t: TranslationDict;
  copy: (english: string) => string;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({
  children,
  initialLocale = "en",
}: {
  children: React.ReactNode;
  initialLocale?: Locale;
}) {
  const [locale, setLocale] = useState<Locale>(initialLocale);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      isRtl: locale === "ur",
      t: translations[locale],
      copy: (english) =>
        locale === "ur"
          ? (workspaceUrdu[english] ?? translateUi(english, locale))
          : english,
      setLocale,
      toggleLocale: () => setLocale((prev) => (prev === "en" ? "ur" : "en")),
    }),
    [locale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used within I18nProvider");
  }
  return ctx;
}

// Display-only components can also render outside the app shell (default English).
export function useTextCopy(): (english: string) => string {
  return useContext(I18nContext)?.copy ?? ((text: string) => text);
}

export function useTextLocale(): Locale {
  return useContext(I18nContext)?.locale ?? "en";
}
