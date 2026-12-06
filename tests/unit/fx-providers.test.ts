import { describe, expect, it } from "vitest";
import { fetchWithFallback, parseEcbRates } from "../../shared/fx/providers.js";

describe("FX provider data handling", () => {
  it("parses ECB euro-base data into USD-base rates", () => {
    const data = parseEcbRates('<Cube time="2026-12-04"><Cube currency="USD" rate="1.16"/><Cube currency="INR" rate="104.4"/></Cube>');
    expect(data.date).toBe("2026-12-04");
    expect(data.rates.USD).toBe("1");
    expect(Number(data.rates.INR)).toBeCloseTo(90);
  });
  it("falls back when the primary provider fails", async () => {
    const result = await fetchWithFallback(["primary", "fallback"] as const, async (provider) => {
      if (provider === "primary") throw new Error("offline");
      return "cached-compatible data";
    });
    expect(result).toEqual({ provider: "fallback", data: "cached-compatible data" });
  });
});
