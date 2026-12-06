import { describe, expect, it } from "vitest";
import { conversionResult, crossRate, parseShorthandAmount, rateFreshness } from "../../shared/fx/calculator";

describe("indicative FX calculator", () => {
  it("expands common finance shorthand", () => {
    expect(parseShorthandAmount("1.5L")).toBe("150000");
    expect(parseShorthandAmount("2Cr")).toBe("20000000");
    expect(parseShorthandAmount("10k")).toBe("10000");
  });
  it("calculates cross rates from USD reference values", () => {
    expect(crossRate("USD", "EUR", "INR", { EUR: "0.9", INR: "83" })).toBe("92.22222222");
  });
  it("converts in both directions and supports EUR to USD cross rates", () => {
    expect(crossRate("USD", "USD", "INR", { INR: "83" })).toBe("83.00000000");
    expect(crossRate("USD", "INR", "USD", { INR: "83" })).toBe("0.01204819");
    expect(crossRate("USD", "EUR", "USD", { EUR: "0.9" })).toBe("1.11111111");
  });
  it("applies a percentage spread on either side of the indicative value", () => {
    const result = conversionResult("100", "83", "INR", "1.5");
    expect(result?.resultMinor).toBe(830000n);
    expect(result?.buyMinor).toBe(817550n);
    expect(result?.sellMinor).toBe(842450n);
  });
  it("handles empty and zero amounts and uses zero minor digits for JPY", () => {
    expect(parseShorthandAmount("")).toBeNull();
    expect(conversionResult("0", "83", "INR")?.resultMinor).toBe(0n);
    expect(conversionResult("10", "150", "JPY")?.decimals).toBe(0);
    expect(conversionResult("10", "150", "JPY")?.resultMinor).toBe(1500n);
  });
  it("marks old quotes stale and refresh-due quotes with a warning", () => {
    const now = Date.parse("2026-12-04T12:00:00Z");
    expect(rateFreshness("2026-12-02T12:00:00Z", now, 60, 24)).toMatchObject({ stale: true, warning: true });
  });
});
