export type ReleaseWeights = { netKg: number | null; grossKg: number | null };
export function releaseWeights(input: {
  orderNetKg: unknown;
  orderGrossKg: unknown;
  orderQuantity: unknown;
  releaseQuantity: unknown;
  netOverrideKg?: unknown;
  grossOverrideKg?: unknown;
}): ReleaseWeights;
