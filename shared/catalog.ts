export function parseVariantAttributes(text: string): Record<string, string> {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length > 8)
    throw new Error("Use at most eight variant attributes.");
  const entries = lines.map((line) => {
    const split = line.indexOf("=");
    const key = line.slice(0, split).trim();
    const value = line.slice(split + 1).trim();
    if (split < 1 || !key || key.length > 40 || !value || value.length > 80)
      throw new Error(
        "Each variant attribute must be Key=Value (key up to 40, value up to 80 characters).",
      );
    return [key, value] as const;
  });
  if (new Set(entries.map(([key]) => key)).size !== entries.length)
    throw new Error("Variant attribute names must be unique.");
  return Object.fromEntries(entries);
}

export function variantText(attributes: Record<string, string> = {}): string {
  return Object.entries(attributes)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
}
