/**
 * Integer-paisa money formatting utilities.
 *
 * Invariant: Money is always stored and transferred as integer paisa (1 PKR = 100 paisa).
 * Never perform floating-point financial arithmetic in UI code.
 */

const LRI = "\u2066"; // Left-to-Right Isolate for mixed-direction RTL rendering
const PDI = "\u2069"; // Pop Directional Isolate

export function assertIntegerPaisa(paisa: number): void {
  if (!Number.isSafeInteger(paisa)) {
    throw new RangeError(
      `Expected safe integer paisa, received: ${String(paisa)}`,
    );
  }
}

export function parsePkr(input: string, allowZero = false): number {
  if (!/^\d+(?:\.\d{1,2})?$/.test(input.trim()))
    throw new Error("Enter a PKR amount with at most two decimal places.");
  const [whole = "0", fraction = ""] = input.trim().split(".");
  const value = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (
    value < 0n ||
    (!allowZero && value === 0n) ||
    value > BigInt(Number.MAX_SAFE_INTEGER)
  )
    throw new Error("Amount is outside the supported range.");
  return Number(value);
}

/**
 * Formats integer paisa into display PKR without floating-point division.
 * Example: 1000000 -> "Rs 10,000", 12550 -> "Rs 125.50", -50000 -> "-Rs 500".
 * Wraps output in LTR isolates so Urdu RTL text never scrambles currency/sign order.
 */
export function formatPkr(
  paisa: number,
  options?: { isolateLtr?: boolean },
): string {
  assertIntegerPaisa(paisa);

  const negative = paisa < 0;
  const absPaisa = negative ? -paisa : paisa;
  const wholeRupees = Math.trunc(absPaisa / 100);
  const remainderPaisa = absPaisa % 100;

  const groupedRupees = wholeRupees
    .toString(10)
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");

  const decimalPart =
    remainderPaisa > 0
      ? `.${remainderPaisa.toString(10).padStart(2, "0")}`
      : "";

  const formatted = `${negative ? "-" : ""}Rs ${groupedRupees}${decimalPart}`;
  return options?.isolateLtr === false ? formatted : `${LRI}${formatted}${PDI}`;
}

/**
 * Isolates order IDs and technical codes (e.g. "#ORD-10488") in LTR direction
 * so they remain readable inside Urdu RTL sentences.
 */
export function formatCodeLtr(code: string): string {
  return `${LRI}${code}${PDI}`;
}

/**
 * Computes integer line subtotal (unitPaisa * quantity) strictly in integer space.
 * Only for display of server-supplied line items; server total_paisa remains authoritative.
 */
export function multiplyIntegerPaisa(
  unitPaisa: number,
  quantity: number,
): number {
  assertIntegerPaisa(unitPaisa);
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    throw new RangeError(
      `Expected non-negative safe integer quantity, received: ${String(quantity)}`,
    );
  }
  const product = unitPaisa * quantity;
  if (!Number.isSafeInteger(product)) {
    throw new RangeError("Integer paisa overflow");
  }
  return product;
}
