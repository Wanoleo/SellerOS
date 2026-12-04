import { dictionary } from "./urdu-data.json";

export const urduCopy: Readonly<Record<string, string>> = dictionary;
export function translateUi(text: string, locale: string): string {
  return locale === "ur" ? (urduCopy[text] ?? text) : text;
}
