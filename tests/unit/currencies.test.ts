import { describe, expect, it } from "vitest";
import { currencies, findCurrency } from "../../shared/constants/currencies";
import { bootstrapAdminSchema, exchangeRateSchema, loginSchema } from "../../shared/schemas/auth";

describe("currency reference data", () => {
  it("puts the configured top 12 currencies first in order", () => {
    expect(currencies.slice(0, 12).map(({ code }) => code)).toEqual([
      "INR", "USD", "EUR", "GBP", "AED", "JPY", "SGD", "CNY", "CAD", "AUD", "CHF", "SAR",
    ]);
  });

  it("uses the specified minor-unit scales", () => {
    expect(findCurrency("JPY")?.decimals).toBe(0);
    expect(findCurrency("KWD")?.decimals).toBe(3);
    expect(findCurrency("USD")?.decimals).toBe(2);
  });

  it("supports currency-code lookup and includes a broad catalog", () => {
    expect(findCurrency("aed")?.name).toContain("Dirham");
    expect(currencies.length).toBeGreaterThanOrEqual(150);
  });
});

describe("shared API validation", () => {
  it("requires long bootstrap passwords and valid login emails", () => {
    expect(bootstrapAdminSchema.safeParse({ name: "Ops Admin", email: "admin@nexus.example", password: "short" }).success).toBe(false);
    expect(loginSchema.safeParse({ email: "operator@nexus.example", password: "x" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "not-an-email", password: "x" }).success).toBe(false);
  });

  it("accepts decimal text for exchange rates and rejects floating point input", () => {
    const base = { currency: "USD", rate_date: "2026-12-04", rate_type: "customs_export" };
    expect(exchangeRateSchema.safeParse({ ...base, rate_to_inr: "83.123456" }).success).toBe(true);
    expect(exchangeRateSchema.safeParse({ ...base, rate_to_inr: 83.123456 }).success).toBe(false);
  });
});
