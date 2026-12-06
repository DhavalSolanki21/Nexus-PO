import { describe, expect, it } from "vitest";
import { currencySymbol, formatMoney } from "../../assets/client/money.js";

describe("currency display", () => {
  it("shows the localized currency sign and unambiguous ISO code", () => {
    expect(formatMoney("1234.5", "INR")).toContain("₹");
    expect(formatMoney("1234.5", "INR")).toContain("INR");
    expect(formatMoney("1234.5", "EUR", "en-US")).toContain("€");
    expect(formatMoney("1234.5", "EUR", "en-US")).toContain("EUR");
  });

  it("accepts grouped decimal text and handles missing values", () => {
    expect(formatMoney("1,234.50", "USD", "en-US")).toContain("$1,234.50");
    expect(formatMoney("", "USD")).toBe("—");
    expect(formatMoney("not an amount", "USD")).toBe("—");
  });

  it("returns a safe symbol for valid and invalid currency codes", () => {
    expect(currencySymbol("INR")).toBe("₹");
    expect(currencySymbol("bad")).toBe("BAD");
  });
});
