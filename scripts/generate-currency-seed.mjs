import { writeFile } from "node:fs/promises";

const top = ["INR", "USD", "EUR", "GBP", "AED", "JPY", "CNY", "SGD", "AUD", "CAD", "CHF", "SAR"];
const topSymbols = { INR: "₹", USD: "$", EUR: "€", GBP: "£", AED: "د.إ", JPY: "¥", CNY: "¥", SGD: "S$", AUD: "A$", CAD: "C$", CHF: "CHF", SAR: "﷼" };
const inactiveLegacy = new Set(["CUC", "HRK", "SLL", "SVC", "ZWL"]);
const zero = new Set(["BIF", "CLP", "DJF", "GNF", "ISK", "JPY", "KMF", "KRW", "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF"]);
const three = new Set(["BHD", "IQD", "JOD", "KWD", "LYD", "OMR", "TND"]);
const displayNames = new Intl.DisplayNames(["en"], { type: "currency" });
const codes = Intl.supportedValuesOf("currency").filter((code) => code !== "XXX" && !inactiveLegacy.has(code));
const ordered = [...top, ...codes.filter((code) => !top.includes(code)).sort()];
const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;
const rows = ordered.map((code, index) => {
  const symbol = topSymbols[code] ?? new Intl.NumberFormat("en", { style: "currency", currency: code, currencyDisplay: "narrowSymbol" })
    .formatToParts(1).find((part) => part.type === "currency")?.value ?? code;
  const decimals = zero.has(code) ? 0 : three.has(code) ? 3 : 2;
  const rank = index < top.length ? index + 1 : "NULL";
  return `(${quote(code)},${quote(displayNames.of(code) ?? code)},${quote(symbol)},${decimals},${index < top.length ? 1 : 0},${rank})`;
});
const sql = `-- Generated from the runtime's current ISO currency data. Re-run scripts/generate-currency-seed.mjs to refresh.\nINSERT OR IGNORE INTO currencies(code,name,symbol,decimals,is_top,top_rank) VALUES\n${rows.join(",\n")};\n`;
await writeFile(new URL("../migrations/0003_currency_seed.sql", import.meta.url), sql, "utf8");
console.log(`Wrote ${ordered.length} prioritized currency rows.`);
