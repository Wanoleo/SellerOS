import { describe, expect, it } from "vitest";
import { previewCsv } from "../lib/csv";
describe("bounded merchant CSV preview", () => {
  it("handles BOM, CRLF, quoted commas, escaped quotes and newlines", () => {
    const result = previewCsv(
      '\uFEFFreference,amount,timestamp,note\r\nTX1,"1,000.00",2026-12-02T09:00:00Z,"a ""quoted""\nline"\r\n',
    );
    expect(result.rows).toEqual([
      ["TX1", "1,000.00", "2026-12-02T09:00:00Z", 'a "quoted"\nline'],
    ]);
  });
  it("supports documented header aliases", () =>
    expect(
      previewCsv("Transaction ID,Credit Amount,Date\na,1,2026-12-02T09:00:00Z")
        .rows,
    ).toHaveLength(1));
  it.each([
    "reference,reference,amount,timestamp\na,b,1,x",
    "reference,amount,date\na,1",
    'reference,amount,date\n"unclosed,1,x',
    'reference,amount,date\n"a"b,1,x',
    "reference,amount,date\n",
  ])("rejects ambiguous or malformed structure", (value) =>
    expect(() => previewCsv(value)).toThrow(),
  );
  it("bounds byte size and record count", () => {
    expect(() => previewCsv("x".repeat(262145))).toThrow();
    expect(() =>
      previewCsv("reference,amount,date\n" + "a,1,x\n".repeat(101)),
    ).toThrow();
  });
  it("does not decide whether a payment record is financially valid", () => {
    const result = previewCsv(
      "reference,amount,timestamp\nTX1,not-money,not-a-time",
    );
    expect(result.rows[0]?.[1]).toBe("not-money");
  });
});
