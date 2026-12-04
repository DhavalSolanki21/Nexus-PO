import { findCurrency } from "../constants/currencies";

const pow10 = (places: number) => 10n ** BigInt(places);

export function parseShorthandAmount(input: string): string | null {
  const cleaned = input.trim().replace(/[₹$€£¥,\s]/g, "").toLowerCase();
  const match = cleaned.match(/^([+-]?\d+(?:\.\d+)?)(k|m|l|cr)?$/);
  if (!match) return null;
  const [whole, fraction = ""] = match[1].replace(/^[+-]/, "").split(".");
  const negative = match[1].startsWith("-");
  const scale = 6;
  const minor = BigInt(whole) * pow10(scale) + BigInt(fraction.slice(0, scale).padEnd(scale, "0") || "0");
  const multiplier = match[2] === "k" ? 1_000n : match[2] === "m" ? 1_000_000n : match[2] === "l" ? 100_000n : match[2] === "cr" ? 10_000_000n : 1n;
  const expanded = minor * multiplier;
  const integer = expanded / pow10(scale);
  const remainder = (expanded % pow10(scale)).toString().padStart(scale, "0").replace(/0+$/, "");
  return `${negative ? "-" : ""}${integer}${remainder ? `.${remainder}` : ""}`;
}

export function decimalToScaled(value: string, scale = 8): bigint | null {
  const match = value.trim().match(/^([+-]?)(\d+)(?:\.(\d+))?$/);
  if (!match) return null;
  const sign = match[1] === "-" ? -1n : 1n;
  const fraction = match[3] ?? "";
  let result = BigInt(match[2]) * pow10(scale) + BigInt(fraction.slice(0, scale).padEnd(scale, "0") || "0");
  if ((fraction[scale] ?? "0") >= "5") result += 1n;
  return result * sign;
}

export function crossRate(base: string, from: string, to: string, rates: Record<string, string>, precision = 8): string | null {
  const fromRate = from === base ? pow10(precision) : decimalToScaled(rates[from] ?? "", precision);
  const toRate = to === base ? pow10(precision) : decimalToScaled(rates[to] ?? "", precision);
  if (fromRate == null || toRate == null || fromRate <= 0n || toRate < 0n) return null;
  const numerator = toRate * pow10(precision);
  const result = (numerator + fromRate / 2n) / fromRate;
  const sign = result < 0n ? "-" : "";
  const absolute = result < 0n ? -result : result;
  const digits = absolute.toString().padStart(precision + 1, "0");
  return `${sign}${digits.slice(0, -precision)}.${digits.slice(-precision)}`;
}

function moneyMinor(amount: string, rate: string, decimals: number, spreadPercent = "0"): bigint | null {
  const amountScaled = decimalToScaled(amount, 8);
  const rateScaled = decimalToScaled(rate, 8);
  const spreadScaled = decimalToScaled(spreadPercent, 6);
  if (amountScaled == null || rateScaled == null || spreadScaled == null || amountScaled < 0n || rateScaled < 0n) return null;
  const factorBase = 100n * pow10(6);
  const multiplier = factorBase + spreadScaled;
  const denominator = pow10(16) * factorBase;
  const numerator = amountScaled * rateScaled * multiplier * pow10(decimals);
  return (numerator + denominator / 2n) / denominator;
}

export function conversionResult(amount: string, rate: string, targetCurrency: string, spreadPercent = "0") {
  const currency = findCurrency(targetCurrency);
  if (!currency) return null;
  const resultMinor = moneyMinor(amount, rate, currency.decimals, "0");
  const spread = decimalToScaled(spreadPercent, 6);
  if (resultMinor == null || spread == null || spread < 0n || spread > 100_000_000n) return null;
  const buyMinor = moneyMinor(amount, rate, currency.decimals, `-${spreadPercent}`);
  const sellMinor = moneyMinor(amount, rate, currency.decimals, spreadPercent);
  if (buyMinor == null || sellMinor == null) return null;
  return { resultMinor, buyMinor, sellMinor, decimals: currency.decimals };
}

export function rateFreshness(fetchedAt: string, now: number, refreshMinutes: number, staleAfterHours: number) {
  const ageMs = Math.max(0, now - Date.parse(fetchedAt));
  const hours = ageMs / 3_600_000;
  return { ageMs, stale: hours > staleAfterHours, warning: hours > (refreshMinutes * 3) / 60 };
}

export function formatMinor(amountMinor: string | bigint, currencyCode: string, locale?: string): string {
  const currency = findCurrency(currencyCode);
  if (!currency) return `${currencyCode} ${amountMinor}`;
  const major = Number(amountMinor) / 10 ** currency.decimals;
  const selectedLocale = locale ?? (currencyCode === "INR" ? "en-IN" : "en-US");
  return new Intl.NumberFormat(selectedLocale, { style: "currency", currency: currencyCode, minimumFractionDigits: currency.decimals, maximumFractionDigits: currency.decimals }).format(major);
}
