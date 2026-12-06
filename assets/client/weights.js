function decimal(value) {
  if (value == null || String(value).trim() === "") return null;
  const text = String(value).trim().replace(/,/g, "");
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function kilograms(value) {
  if (value == null || String(value).trim() === "") return null;
  let text = String(value).trim();
  if (text.includes(",") && !text.includes(".")) text = /,\d{1,2}\s*(?:kg|kgs|kilograms?|g|grams?|t|tons?|tonnes?|lbs?)?$/i.test(text) ? text.replace(",", ".") : text.replace(/,/g, "");
  else text = text.replace(/,/g, "");
  const match = text.match(/^(\d+(?:\.\d*)?|\.\d+)\s*(kg|kgs|kilograms?|g|grams?|t|tons?|tonnes?|lbs?)?$/i);
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount < 0) return null;
  const unit = (match[2] ?? "kg").toLowerCase();
  const factor = ["g", "gram", "grams"].includes(unit) ? 0.001
    : ["t", "ton", "tons", "tonne", "tonnes"].includes(unit) ? 1000
    : ["q", "quintal", "quintals"].includes(unit) ? 100
    : ["lb", "lbs", "pound", "pounds"].includes(unit) ? 0.45359237 : 1;
  return amount * factor;
}

const WEIGHT_UNIT_TO_KG = Object.freeze({ kg: 1, ton: 1000, g: 0.001, lb: 0.45359237, quintal: 100 });

/** Convert a displayed weight to the canonical kilogram storage unit. */
export function weightToKg(value, unit = "kg") {
  if (value == null || String(value).trim() === "") return null;
  const factor = WEIGHT_UNIT_TO_KG[String(unit).toLowerCase()];
  if (!factor) return null;
  const amount = decimal(value);
  return amount == null ? null : Number((amount * factor).toFixed(6));
}

/** Convert a canonical kilogram weight to the selected display unit. */
export function weightFromKg(value, unit = "kg") {
  if (value == null || !Number.isFinite(Number(value))) return null;
  const factor = WEIGHT_UNIT_TO_KG[String(unit).toLowerCase()];
  return factor ? Number((Number(value) / factor).toFixed(6)) : null;
}

/** Allocate PO-level kilogram totals to a release by its share of ordered quantity. */
export function releaseWeights(input) {
  const orderQty = decimal(input.orderQuantity);
  const releaseQty = decimal(input.releaseQuantity);
  const orderNet = kilograms(input.orderNetKg);
  const orderGross = kilograms(input.orderGrossKg);
  const ratio = orderQty && releaseQty != null && releaseQty > 0 ? releaseQty / orderQty : null;
  const netOverride = kilograms(input.netOverrideKg);
  const grossOverride = kilograms(input.grossOverrideKg);
  const netKg = netOverride ?? (orderNet != null && ratio != null ? orderNet * ratio : null);
  const grossKg = grossOverride ?? (orderGross != null && ratio != null ? orderGross * ratio : netKg);
  if (netKg != null && grossKg != null && grossKg + 1e-9 < netKg) {
    throw new Error(`Gross weight (${grossKg.toFixed(3)} kg) cannot be below net weight (${netKg.toFixed(3)} kg).`);
  }
  return {
    netKg: netKg == null ? null : Number(netKg.toFixed(3)),
    grossKg: grossKg == null ? null : Number(grossKg.toFixed(3)),
  };
}
