import { describe, expect, it } from "vitest";
import { amountToWords } from "../../shared/documents/amountWords.js";

describe("currency-aware amount in words", () => {
  it("uses Indian grouping for rupees", () => {
    expect(amountToWords("2668547", "INR")).toBe("Twenty Six Lakh Sixty Eight Thousand Five Hundred Forty Seven Rupees Only");
    expect(amountToWords("1000.25", "INR")).toBe("One Thousand Rupees and Twenty Five Paise Only");
  });
  it("uses minor units and international grouping for USD", () => {
    expect(amountToWords("10000.25", "USD")).toBe("Ten Thousand Dollars and Twenty Five Cents Only");
  });
  it("omits minor units for JPY", () => {
    expect(amountToWords("1000.4", "JPY")).toBe("One Thousand Yen Only");
  });
  it("rejects formatted strings that are not safe numeric input", () => {
    expect(() => amountToWords("1,000.00 xyz", "EUR")).toThrow(/valid amount/);
  });
});
