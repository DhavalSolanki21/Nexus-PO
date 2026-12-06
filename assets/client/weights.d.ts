export type WeightUnit = "kg" | "ton" | "g" | "lb" | "quintal";

export function releaseWeights(input: {
  orderQuantity: number | string;
  releaseQuantity: number | string;
  orderNetKg: number | string | null;
  orderGrossKg: number | string | null;
  netOverrideKg?: number | string | null;
  grossOverrideKg?: number | string | null;
}): { netKg: number | null; grossKg: number | null };

export function weightToKg(value: number | string | null, unit?: WeightUnit): number | null;
export function weightFromKg(value: number | string | null, unit?: WeightUnit): number | null;
