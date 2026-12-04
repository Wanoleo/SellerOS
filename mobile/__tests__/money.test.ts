import {
  assertIntegerPaisa,
  formatCodeLtr,
  formatPkr,
  multiplyIntegerPaisa,
  parsePkr,
} from "../src/utils/money";

describe("money utilities (integer paisa)", () => {
  it("parses exact merchant amounts and rejects truncation or overflow", () => {
    expect(parsePkr("1500.25")).toBe(150025);
    expect(parsePkr("90071992547409.91")).toBe(Number.MAX_SAFE_INTEGER);
    expect(parsePkr("0.00", true)).toBe(0);
    for (const value of ["0", "12.345", "1e3", "-2", "90071992547409.92"])
      expect(() => parsePkr(value)).toThrow();
  });
  it("formats whole rupee amounts with comma grouping and LTR isolation", () => {
    expect(formatPkr(1000000)).toBe("\u2066Rs 10,000\u2069");
    expect(formatPkr(2450000, { isolateLtr: false })).toBe("Rs 24,500");
    expect(formatPkr(0, { isolateLtr: false })).toBe("Rs 0");
  });

  it("formats fractional paisa accurately without floating-point arithmetic", () => {
    expect(formatPkr(12550, { isolateLtr: false })).toBe("Rs 125.50");
    expect(formatPkr(105, { isolateLtr: false })).toBe("Rs 1.05");
    expect(formatPkr(-50000, { isolateLtr: false })).toBe("-Rs 500");
  });

  it("rejects non-integer floating-point values", () => {
    expect(() => assertIntegerPaisa(100.5)).toThrow(RangeError);
    expect(() => formatPkr(Number.NaN)).toThrow(RangeError);
    expect(() => formatPkr(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it("multiplies integer paisa and quantity safely", () => {
    expect(multiplyIntegerPaisa(500000, 2)).toBe(1000000);
    expect(() => multiplyIntegerPaisa(500000, -1)).toThrow(RangeError);
  });

  it("wraps order codes in LTR directional isolates for RTL compatibility", () => {
    expect(formatCodeLtr("#ORD-10488")).toBe("\u2066#ORD-10488\u2069");
  });
});
