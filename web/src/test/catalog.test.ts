import { describe, expect, it } from "vitest";
import { parseVariantAttributes, variantText } from "../../../shared/catalog";

describe("catalog variant boundaries", () => {
  it("preserves values and treats prototype-looking names as plain data", () => {
    const result = parseVariantAttributes("Size=Large\n__proto__=plain data");
    expect(result.Size).toBe("Large");
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
    expect(Object.hasOwn(result, "__proto__")).toBe(true);
    expect(parseVariantAttributes(variantText(result))).toEqual(result);
  });
  it("rejects ambiguous duplicates and oversized attributes", () => {
    for (const value of [
      "Size=L\nSize=S",
      "missing",
      "key=",
      "k=" + "v".repeat(81),
      Array.from({ length: 9 }, (_, i) => `k${i}=v`).join("\n"),
    ])
      expect(() => parseVariantAttributes(value)).toThrow();
  });
});
