export function money(paisa: number, locale = "en-PK"): string {
  if (!Number.isSafeInteger(paisa))
    throw new Error("Money must be safe integer paisa");
  const value = BigInt(paisa);
  const magnitude = value < 0n ? -value : value;
  const rupees = magnitude / 100n;
  const cents = magnitude % 100n;
  return `${value < 0n ? "−" : ""}Rs ${rupees.toLocaleString(locale)}${cents ? "." + cents.toString().padStart(2, "0") : ""}`;
}

export function toPaisa(input: string): number {
  if (!/^\d+(\.\d{1,2})?$/.test(input.trim()))
    throw new Error("Enter rupees with at most two decimal places");
  const [whole = "0", fraction = ""] = input.trim().split(".");
  const value = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (value > BigInt(Number.MAX_SAFE_INTEGER))
    throw new Error("Amount exceeds the supported limit");
  return Number(value);
}
