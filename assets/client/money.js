const formatterCache = new Map();

function numericAmount(value) {
  if (value == null || String(value).trim() === "") return null;
  const amount = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(amount) ? amount : null;
}

/** Format a money amount with its localized symbol and ISO currency code. */
export function formatMoney(value, currency = "INR", locale) {
  const amount = numericAmount(value);
  if (amount == null) return "—";
  const code = String(currency || "INR").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) return `${amount.toLocaleString(locale || "en-IN")} ${code || "INR"}`;
  const key = `${locale || "en-IN"}:${code}`;
  let formatter = formatterCache.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale || "en-IN", {
      style: "currency",
      currency: code,
      currencyDisplay: "narrowSymbol",
    });
    formatterCache.set(key, formatter);
  }
  return `${formatter.format(amount)} ${code}`;
}

/** Return the currency's localized narrow sign for compact form adornments. */
export function currencySymbol(currency = "INR", locale = "en-IN") {
  const code = String(currency || "INR").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) return code;
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency: code, currencyDisplay: "narrowSymbol" })
      .formatToParts(0).find((part) => part.type === "currency")?.value || code;
  } catch {
    return code;
  }
}
