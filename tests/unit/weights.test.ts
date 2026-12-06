import { describe, expect, it } from "vitest";
import { releaseWeights } from "../../shared/operations/weights.js";

describe("release weight allocation", () => {
  it("allocates the PO net and gross weights proportionally to released quantity", () => {
    expect(releaseWeights({ orderNetKg: "500", orderGrossKg: "550", orderQuantity: 100, releaseQuantity: 40 }))
      .toEqual({ netKg: 200, grossKg: 220 });
  });

  it("uses explicit weights when supplied and normalizes to three decimals", () => {
    expect(releaseWeights({ orderNetKg: 500, orderGrossKg: 550, orderQuantity: 100, releaseQuantity: 40, netOverrideKg: "201.23456", grossOverrideKg: "220.5" }))
      .toEqual({ netKg: 201.235, grossKg: 220.5 });
  });
  it("normalizes ton and gram inputs into the stored kilogram unit", () => {
    expect(releaseWeights({ orderNetKg: "1.2 ton", orderGrossKg: "1210 kg", orderQuantity: 100, releaseQuantity: 50 }))
      .toEqual({ netKg: 600, grossKg: 605 });
  });

  it("rejects gross weight below net weight", () => {
    expect(() => releaseWeights({ orderNetKg: 500, orderGrossKg: 550, orderQuantity: 100, releaseQuantity: 40, netOverrideKg: 210, grossOverrideKg: 205 }))
      .toThrow(/Gross weight.*below net weight/);
  });

  it("returns missing totals as null instead of converting blanks to zero", () => {
    expect(releaseWeights({ orderNetKg: "", orderGrossKg: "", orderQuantity: 100, releaseQuantity: 40 }))
      .toEqual({ netKg: null, grossKg: null });
  });
});
