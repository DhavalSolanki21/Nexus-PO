const units = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function underThousand(value) {
  if (value < 20) return units[value];
  if (value < 100) return `${tens[Math.floor(value / 10)]}${value % 10 ? ` ${units[value % 10]}` : ""}`;
  return `${units[Math.floor(value / 100)]} Hundred${value % 100 ? ` ${underThousand(value % 100)}` : ""}`;
}

function integerWords(value, indian) {
  if (!value) return "Zero";
  if (!indian) {
    const names = ["", "Thousand", "Million", "Billion", "Trillion"];
    const groups = [];
    while (value > 0) { groups.unshift(value % 1000); value = Math.floor(value / 1000); }
    if (groups.length > names.length) throw new RangeError("Amount is too large to spell out.");
    return groups.map((group, index) => group ? `${underThousand(group)}${names[groups.length - index - 1] ? ` ${names[groups.length - index - 1]}` : ""}` : "").filter(Boolean).join(" ");
  }
  const groups = [value % 1000]; value = Math.floor(value / 1000);
  const names = ["", "Thousand", "Lakh", "Crore", "Arab", "Kharab"];
  while (value > 0) { groups.push(value % 100); value = Math.floor(value / 100); }
  if (groups.length > names.length + 1) throw new RangeError("Amount is too large to spell out.");
  return groups.map((group, index) => group ? `${underThousand(group)}${names[index] ? ` ${names[index]}` : ""}` : "").filter(Boolean).reverse().join(" ");
}

const currencyNames = {
  INR: ["Rupee", "Rupees", "Paisa", "Paise"], USD: ["Dollar", "Dollars", "Cent", "Cents"], EUR: ["Euro", "Euros", "Cent", "Cents"],
  GBP: ["Pound", "Pounds", "Penny", "Pence"], AED: ["Dirham", "Dirhams", "Fils", "Fils"], JPY: ["Yen", "Yen", "", ""],
};

export function amountToWords(value, currency = "INR") {
  const code = String(currency).toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) throw new Error("Choose a valid ISO currency code.");
  const raw = String(value ?? "").trim().replace(/,/g, "");
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)) throw new Error("Enter a valid amount before generating amount in words.");
  const decimals = new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits;
  const scale = 10 ** decimals;
  const amountMinor = Math.round(Number(raw) * scale);
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) throw new RangeError("Amount is outside the supported range.");
  const major = Math.floor(amountMinor / scale);
  const minor = amountMinor % scale;
  const [singular, plural, subunit, subunitPlural] = currencyNames[code] ?? [code, code, decimals ? "Minor unit" : "", decimals ? "Minor units" : ""];
  const majorText = `${integerWords(major, code === "INR")} ${major === 1 ? singular : plural}`;
  const minorText = decimals && minor ? ` and ${integerWords(minor, code === "INR")} ${minor === 1 ? subunit : subunitPlural}` : "";
  return `${majorText}${minorText} Only`;
}
