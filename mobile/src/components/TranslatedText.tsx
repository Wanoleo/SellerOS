import { useTextCopy } from "../i18n/context";

export function TranslatedText({
  text,
  leading,
  trailing,
}: {
  text: string;
  leading?: boolean;
  trailing?: boolean;
}) {
  const copy = useTextCopy();
  return `${leading ? " " : ""}${copy(text)}${trailing ? " " : ""}`;
}
