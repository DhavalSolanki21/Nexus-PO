export interface Currency {
  code: string;
  name: string;
  symbol: string;
  decimals: 0 | 2 | 3;
  topRank: number | null;
}

const priority = ["INR", "USD", "EUR", "GBP", "AED", "JPY", "SGD", "CNY", "CAD", "AUD", "CHF", "SAR"];
const prioritySymbols: Record<string, string> = { INR: "₹", USD: "$", EUR: "€", GBP: "£", AED: "د.إ", JPY: "¥", CNY: "¥", SGD: "S$", AUD: "A$", CAD: "C$", CHF: "CHF", SAR: "﷼" };
const zeroDecimal = new Set([
  "BIF", "CLP", "DJF", "GNF", "ISK", "JPY", "KMF", "KRW", "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF",
]);
const threeDecimal = new Set(["BHD", "IQD", "JOD", "KWD", "LYD", "OMR", "TND"]);

// Build-time/runtime ICU provides the ISO currency codes, localized names and symbols.
// Decimal scales are overridden from the production specification for accounting safety.
const displayNames = new Intl.DisplayNames(["en"], { type: "currency" });
const codes = typeof Intl.supportedValuesOf === "function"
  ? Intl.supportedValuesOf("currency").filter((code) => code !== "XXX")
  : priority;
const allCodes = [...priority, ...codes.filter((code) => !priority.includes(code)).sort()];

export const currencies: Currency[] = allCodes.map((code, index) => {
  const parts = new Intl.NumberFormat("en", { style: "currency", currency: code, currencyDisplay: "narrowSymbol" }).formatToParts(1);
  return {
    code,
    name: displayNames.of(code) ?? code,
    symbol: prioritySymbols[code] ?? parts.find((part) => part.type === "currency")?.value ?? code,
    decimals: (zeroDecimal.has(code) ? 0 : threeDecimal.has(code) ? 3 : 2) as Currency["decimals"],
    topRank: index < priority.length ? index + 1 : null,
  };
});

export function findCurrency(code: string): Currency | undefined {
  return currencies.find((currency) => currency.code === code.toUpperCase());
}
