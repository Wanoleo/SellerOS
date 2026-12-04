import { useLanguage } from "../lib/i18n";

export function TranslatedText({
  text,
  leading,
  trailing,
}: {
  text: string;
  leading?: boolean;
  trailing?: boolean;
}) {
  const { t } = useLanguage();
  return `${leading ? " " : ""}${t(text)}${trailing ? " " : ""}`;
}
