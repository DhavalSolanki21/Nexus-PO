import { describe, expect, it } from "vitest";
import { releaseWeights, weightFromKg, weightToKg } from "../../assets/client/weights.js";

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

  it("converts display units to canonical kilograms and back", () => {
    expect(weightToKg("1.2", "ton")).toBe(1200);
    expect(weightToKg("1200", "kg")).toBe(1200);
    expect(weightFromKg(1200, "ton")).toBe(1.2);
    expect(weightToKg("2", "quintal")).toBe(200);
    expect(weightToKg("1000", "g")).toBe(1);
    expect(weightToKg("", "kg")).toBeNull();
  });

  it("keeps multiple release slips aligned with PO totals", () => {
    const first = releaseWeights({ orderNetKg: 500, orderGrossKg: 550, orderQuantity: 100, releaseQuantity: 40 });
    const second = releaseWeights({ orderNetKg: 500, orderGrossKg: 550, orderQuantity: 100, releaseQuantity: 60 });
    expect(first.netKg! + second.netKg!).toBe(500);
    expect(first.grossKg! + second.grossKg!).toBe(550);
  });
});
