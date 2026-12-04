import { currencies, findCurrency } from "../constants/currencies";
import type { ImportField, ImportFieldType } from "./fieldRegistry";

export type IssueSeverity = "error" | "warning" | "info";
export interface ImportIssue { severity: IssueSeverity; code: string; message: string; original: unknown; }
export interface NormalizedCell { value: unknown; issues: ImportIssue[]; }
export interface MappingMatch { fieldKey: string; columnIndex: number | null; confidence: number; status: "mapped" | "suggested" | "unmapped"; reason: string; }
export interface NormalizerOptions { dateFormat?: "DMY" | "MDY" | "YMD" | "D-MMM-Y" | "excel"; defaultCurrency?: string; }

const abbreviations: [RegExp, string][] = [
  [/\bqty\b/g, "quantity"], [/\breqd\b/g, "required"], [/\bno\b|\bnr\b|\bnum\b/g, "number"], [/\bdt\b/g, "date"],
  [/\bdesc\b/g, "description"], [/\bamt\b/g, "amount"], [/\bwt\b/g, "weight"],
  [/\bgst\s*number?\b/g, "gstin"], [/\buom\b|\bunit\b/g, "unit"], [/\bpo\b/g, "purchase order"],
  [/\bcust\b/g, "customer"], [/\baddr\b/g, "address"], [/\bph\b|\bmob\b/g, "phone"], [/\bdia\b/g, "diameter"],
];

export function normalizeHeader(input: string): string {
  let value = String(input ?? "").normalize("NFKC").trim().toLocaleLowerCase("en").replace(/\b([a-z])\.(?=[a-z])/g, "$1").replace(/\.$/, "").replace(/#/g, " number ").replace(/[._-]+/g, " ");
  for (const [pattern, replacement] of abbreviations) value = value.replace(pattern, replacement);
  return value.replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}

export function jaroWinkler(leftInput: string, rightInput: string): number {
  const left = leftInput, right = rightInput;
  if (left === right) return 1;
  if (!left || !right) return 0;
  const range = Math.max(0, Math.floor(Math.max(left.length, right.length) / 2) - 1);
  const lMatch = Array(left.length).fill(false), rMatch = Array(right.length).fill(false);
  let matches = 0;
  for (let i = 0; i < left.length; i += 1) {
    for (let j = Math.max(0, i - range); j <= Math.min(i + range, right.length - 1); j += 1) {
      if (rMatch[j] || left[i] !== right[j]) continue;
      lMatch[i] = true; rMatch[j] = true; matches += 1; break;
    }
  }
  if (!matches) return 0;
  let transpositions = 0, j = 0;
  for (let i = 0; i < left.length; i += 1) if (lMatch[i]) {
    while (!rMatch[j]) j += 1;
    if (left[i] !== right[j]) transpositions += 1;
    j += 1;
  }
  const m = matches, t = transpositions / 2;
  const jaro = (m / left.length + m / right.length + (m - t) / m) / 3;
  let prefix = 0;
  while (prefix < Math.min(4, left.length, right.length) && left[prefix] === right[prefix]) prefix += 1;
  return jaro + prefix * 0.1 * (1 - jaro);
}

function tokenRatio(left: string, right: string): number {
  const a = new Set(left.split(" ").filter(Boolean)), b = new Set(right.split(" ").filter(Boolean));
  if (!a.size || !b.size) return 0;
  const intersection = [...a].filter((token) => b.has(token)).length;
  return (2 * intersection) / (a.size + b.size);
}

function sniffBonus(field: ImportField, values: unknown[]): number {
  const samples = values.filter((value) => String(value ?? "").trim()).slice(0, 3).map(String);
  if (!samples.length) return 0;
  const rate = (test: (value: string) => boolean) => samples.filter(test).length / samples.length;
  const checks: Partial<Record<ImportFieldType, (value: string) => boolean>> = {
    date: (value) => /^\d{4,5}$/.test(value) || /^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(value),
    currency: (value) => currencies.some((currency) => currency.code === value.toUpperCase()) || /^[€£₹]$/.test(value),
    gstin: (value) => /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{3}$/i.test(value.replace(/\s/g, "")),
    pincode: (value) => /^\d{6}$/.test(value),
    phone: (value) => /^[+\d() .-]{7,20}$/.test(value),
    integer: (value) => /^[+-]?(?:\d+|\d{1,3}(?:,\d{2,3})+)(?:\.0+)?$/.test(value),
    decimal: (value) => /^[+-]?[\d,]+(?:\.\d+)?$/.test(value),
  };
  const check = checks[field.type];
  return check && rate(check) >= 0.67 ? 0.15 : 0;
}

export function scoreHeader(field: ImportField, header: string, sampleValues: unknown[] = [], aliases: string[] = []): { score: number; reason: string } {
  const candidate = normalizeHeader(header);
  const exactValues = [field.key, field.label, ...field.synonyms, ...aliases].map(normalizeHeader);
  if (exactValues.includes(candidate)) return { score: 1, reason: aliases.some((alias) => normalizeHeader(alias) === candidate) ? "remembered alias" : "exact synonym" };
  const expanded = abbreviations.reduce((value, [pattern, replacement]) => value.replace(pattern, replacement), candidate);
  let best = 0;
  for (const expected of exactValues) {
    const left = expected;
    best = Math.max(best, jaroWinkler(left, expanded), tokenRatio(left, expanded));
  }
  const fuzzy = best * 0.9;
  const bonus = sniffBonus(field, sampleValues);
  const score = Math.min(0.99, fuzzy + bonus);
  return { score, reason: bonus ? "fuzzy match + sample values fit" : "fuzzy match" };
}

export function autoMapFields(fields: ImportField[], headers: string[], rows: unknown[][], savedAliases: Record<string, string[]> = {}): MappingMatch[] {
  const candidates = fields.flatMap((field) => headers.map((header, columnIndex) => {
    const samples = rows.slice(0, 3).map((row) => row[columnIndex]);
    return { fieldKey: field.key, columnIndex, ...scoreHeader(field, header, samples, savedAliases[field.key] ?? []) };
  })).sort((a, b) => b.score - a.score);
  const assignedFields = new Set<string>(), assignedColumns = new Set<number>();
  const chosen = new Map<string, MappingMatch>();
  for (const item of candidates) {
    if (assignedFields.has(item.fieldKey) || assignedColumns.has(item.columnIndex) || item.score < 0.6) continue;
    assignedFields.add(item.fieldKey); assignedColumns.add(item.columnIndex);
    chosen.set(item.fieldKey, { fieldKey: item.fieldKey, columnIndex: item.columnIndex, confidence: item.score, status: item.score >= 0.9 ? "mapped" : "suggested", reason: item.reason });
  }
  return fields.map((field) => chosen.get(field.key) ?? { fieldKey: field.key, columnIndex: null, confidence: 0, status: "unmapped", reason: "no suitable column" });
}

function issue(severity: IssueSeverity, code: string, message: string, original: unknown): ImportIssue {
  return { severity, code, message, original };
}

function cleanText(value: unknown): string {
  return String(value ?? "").normalize("NFKC").replace(/[\u200B-\u200D\uFEFF\u00A0]/g, " ").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/[\t\r\n ]+/g, " ").trim();
}

function numericText(value: string): { text: string; negative: boolean; percent: boolean } | null {
  let text = value.trim(), negative = false;
  if (/^\(.*\)$/.test(text)) { negative = true; text = text.slice(1, -1); }
  if (text.startsWith("-")) { negative = !negative; text = text.slice(1); }
  else if (text.startsWith("+")) text = text.slice(1);
  const percent = /%\s*$/.test(text);
  text = text.replace(/%\s*$/, "").replace(/[₹$€£¥₩,\s_]/g, "").replace(/[A-Za-z]{3}$/i, "");
  if (/^\d{1,3}(?:,\d{2}|,\d{3})+(?:\.\d+)?$/.test(value.replace(/[₹$€£¥₩\s]/g, ""))) {
    // Commas in Indian/international grouping are removed below; the expression keeps commas valid.
  }
  const raw = value.replace(/[₹$€£¥₩\s]/g, "").replace(/[()]|%/g, "");
  text = raw;
  if (raw.includes(",") && raw.includes(".")) text = raw.lastIndexOf(",") > raw.lastIndexOf(".") ? raw.replace(/\./g, "").replace(",", ".") : raw.replace(/,/g, "");
  else if (raw.includes(",")) {
    const tail = raw.split(",").at(-1) ?? "";
    text = raw.match(/^\d{1,3}(?:,\d{2}|,\d{3})+$/) ? raw.replace(/,/g, "") : tail.length > 0 && tail.length <= 2 ? raw.replace(",", ".") : raw.replace(/,/g, "");
  } else if (raw.includes(".")) text = raw;
  if (!/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(text)) return null;
  return { text, negative, percent };
}

function roundedDecimal(text: string, scale: number, negative: boolean): string {
  const normalized = text.toLowerCase().includes("e") ? String(Number(text)) : text;
  const [wholeRaw, fractionRaw = ""] = normalized.split(".");
  const places = Math.max(0, Math.min(8, scale));
  const whole = wholeRaw || "0";
  const kept = fractionRaw.slice(0, places).padEnd(places, "0");
  let minor = BigInt(`${whole}${kept}` || "0");
  if ((fractionRaw[places] ?? "0") >= "5") minor += 1n;
  const digits = minor.toString().padStart(places + 1, "0");
  const result = places ? `${digits.slice(0, -places)}.${digits.slice(-places)}` : digits;
  return negative && minor !== 0n ? `-${result}` : result;
}

function validDateParts(year: number, month: number, day: number): string | null {
  if (year < 100) year += year <= 69 ? 2000 : 1900;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseDate(value: unknown, format: NormalizerOptions["dateFormat"]): { value: string | null; ambiguous: boolean } {
  if (value instanceof Date && !Number.isNaN(value.valueOf())) return { value: validDateParts(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate()), ambiguous: false };
  if (typeof value === "number" && Number.isFinite(value) && value > 0 && value < 100000) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000);
    return { value: validDateParts(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()), ambiguous: false };
  }
  const text = cleanText(value);
  if (!text) return { value: null, ambiguous: false };
  if (/^\d{5}$/.test(text)) {
    const serial = Number(text);
    const date = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
    return { value: validDateParts(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()), ambiguous: false };
  }
  const iso = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (iso) return { value: validDateParts(Number(iso[1]), Number(iso[2]), Number(iso[3])), ambiguous: false };
  const numeric = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (numeric) {
    const first = Number(numeric[1]), second = Number(numeric[2]), year = Number(numeric[3]);
    const monthFirst = format === "MDY";
    const orderYear = format === "YMD";
    const parts = orderYear ? validDateParts(first, second, Number(numeric[3])) : monthFirst ? validDateParts(year, first, second) : validDateParts(year, second, first);
    const ambiguous = format === undefined && first <= 12 && second <= 12 && first !== second;
    return { value: parts, ambiguous };
  }
  const monthText = text.match(/^(\d{1,2})[- ]([A-Za-z]{3,})[- ](\d{2,4})$/);
  if (monthText) {
    const month = new Date(`${monthText[2]} 1, 2000`).getMonth() + 1;
    return { value: month ? validDateParts(Number(monthText[3]), month, Number(monthText[1])) : null, ambiguous: false };
  }
  return { value: null, ambiguous: false };
}

const stateAliases: Record<string, string> = {
  "andhra pradesh": "37", "arunachal pradesh": "12", assam: "18", bihar: "10", chhattisgarh: "22", goa: "30", gujarat: "24", haryana: "06", "himachal pradesh": "02", jharkhand: "20", karnataka: "29", kerala: "32", "madhya pradesh": "23", maharashtra: "27", manipur: "14", meghalaya: "17", mizoram: "15", nagaland: "13", odisha: "21", punjab: "03", rajasthan: "08", sikkim: "11", "tamil nadu": "33", telangana: "36", tripura: "16", "uttar pradesh": "09", uttarakhand: "05", "west bengal": "19", "andaman and nicobar islands": "35", chandigarh: "04", "dadra and nagar haveli and daman and diu": "26", delhi: "07", "jammu and kashmir": "01", ladakh: "38", lakshadweep: "31", puducherry: "34",
};
const stateAlpha = Object.fromEntries(Object.entries({ "01": "JK", "02": "HP", "03": "PB", "04": "CH", "05": "UK", "06": "HR", "07": "DL", "08": "RJ", "09": "UP", "10": "BR", "11": "SK", "12": "AR", "13": "NL", "14": "MN", "15": "MZ", "16": "TR", "17": "ML", "18": "AS", "19": "WB", "20": "JH", "21": "OR", "22": "CG", "23": "MP", "24": "GJ", "25": "DD", "26": "DN", "27": "MH", "28": "AP", "29": "KA", "30": "GA", "31": "LD", "32": "KL", "33": "TN", "34": "PY", "35": "AN", "36": "TS", "37": "AP", "38": "LA" }).map(([code, alpha]) => [alpha, code]));

export function normalizeImportValue(field: ImportField, original: unknown, options: NormalizerOptions = {}): NormalizedCell {
  const issues: ImportIssue[] = [];
  if (original == null || String(original).trim() === "") return { value: "", issues: field.required ? [issue("error", "IMP-001", `${field.label} is required.`, original)] : [] };
  const raw = cleanText(original);
  if (/^#(?:N\/A|REF!|VALUE!|DIV\/0!|NAME\?)$/i.test(raw)) return { value: "", issues: [issue("error", "IMP-006", "This spreadsheet cell contains a formula error.", original)] };
  if (["text", "longtext", "reference"].includes(field.type)) {
    if (/^\d+(?:\.\d+)?e[+-]?\d+$/i.test(raw) && /(?:number|code|gstin|phone|hsn|pin|po)/i.test(field.key)) return { value: "", issues: [issue("error", "IMP-007", "Excel converted this identifier to scientific notation. Format the column as Text and re-upload.", original)] };
    let value = raw;
    if (field.maxLength && value.length > field.maxLength) return { value, issues: [issue("error", "IMP-008", `${field.label} exceeds ${field.maxLength} characters.`, original)] };
    if (String(original) !== value) issues.push(issue("info", "IMP-100", "Whitespace or non-printing characters were normalised.", original));
    return { value, issues };
  }
  if (field.type === "date") {
    const parsed = parseDate(original, options.dateFormat);
    if (!parsed.value) return { value: "", issues: [issue("error", "IMP-009", "Enter a valid date; for example 04-12-2026.", original)] };
    if (parsed.ambiguous) issues.push(issue("warning", "IMP-110", "This date can mean either day/month or month/day. Select a date format to confirm.", original));
    if (parsed.value < "2000-01-01" || parsed.value > new Date(Date.now() + 366 * 86400000).toISOString().slice(0, 10)) issues.push(issue("warning", "IMP-111", "The date is outside the usual business date range.", original));
    return { value: parsed.value, issues };
  }
  if (field.type === "boolean") {
    const values: Record<string, boolean> = { y: true, yes: true, true: true, "1": true, "✓": true, n: false, no: false, false: false, "0": false, "✗": false };
    const value = values[raw.toLocaleLowerCase("en")];
    return value === undefined ? { value: null, issues: [issue("error", "IMP-012", "Use Yes/No, Y/N, True/False, or 1/0.", original)] } : { value, issues };
  }
  if (field.type === "enum") {
    const normalized = raw.toLocaleLowerCase("en").replace(/[ -]+/g, "_");
    const match = field.enumValues?.find((item) => item.toLocaleLowerCase("en") === normalized || item.replaceAll("_", " ").toLowerCase() === raw.toLowerCase());
    return match ? { value: match, issues } : { value: null, issues: [issue("error", "IMP-013", `Choose one of: ${field.enumValues?.join(", ") ?? "the allowed values"}.`, original)] };
  }
  if (field.type === "currency") {
    const aliases: Record<string, string> = { rs: "INR", "rs.": "INR", rupees: "INR", "indian rupee": "INR", "₹": "INR", "€": "EUR", euro: "EUR", "£": "GBP", "¥": "JPY" };
    const candidate = aliases[raw.toLowerCase()] ?? raw.toUpperCase();
    if (raw === "$") { const fallback = options.defaultCurrency ?? "USD"; return { value: fallback, issues: [issue("warning", "IMP-120", `The $ symbol is ambiguous; assuming ${fallback}. Confirm the currency.`, original)] }; }
    return findCurrency(candidate) ? { value: candidate, issues } : { value: null, issues: [issue("error", "IMP-014", `Unknown currency '${raw}'. Enter a valid ISO currency code.`, original)] };
  }
  if (field.type === "country") {
    const countryAliases: Record<string, string> = { india: "IN", ind: "IN", "united states": "US", usa: "US", "united kingdom": "GB", uk: "GB", germany: "DE", deutschland: "DE", china: "CN", australia: "AU", canada: "CA", "united arab emirates": "AE", uae: "AE" };
    const value = countryAliases[raw.toLowerCase()] ?? raw.toUpperCase();
    return /^[A-Z]{2}$/.test(value) ? { value, issues } : { value: null, issues: [issue("error", "IMP-015", "Use a country name or ISO alpha-2 code.", original)] };
  }
  if (field.type === "indian_state") {
    const lower = raw.toLowerCase();
    const value = stateAliases[lower] ?? stateAlpha[raw.toUpperCase()] ?? (/^\d{1,2}$/.test(raw) ? raw.padStart(2, "0") : "");
    return value && Object.values(stateAliases).includes(value) ? { value, issues } : { value: null, issues: [issue("error", "IMP-016", "Enter a valid Indian state name, GST code, or state abbreviation.", original)] };
  }
  if (["gstin", "pan", "ifsc", "iec", "hsn", "pincode"].includes(field.type)) {
    const value = raw.toUpperCase().replace(/\s/g, "");
    if (/^\d+(?:\.\d+)?e[+-]?\d+$/i.test(raw)) return { value: "", issues: [issue("error", "IMP-007", "Excel converted this identifier to scientific notation. Format the column as Text and re-upload.", original)] };
    const valid = field.type === "gstin" ? isValidGSTIN(value)
      : field.type === "pan" ? /^[A-Z]{5}\d{4}[A-Z]$/.test(value)
      : field.type === "ifsc" ? /^[A-Z]{4}0[A-Z0-9]{6}$/.test(value)
      : field.type === "iec" ? /^[A-Z0-9]{10}$/.test(value)
      : field.type === "hsn" ? /^\d{4}(?:\d{2}){0,2}$/.test(value)
      : /^\d{6}$/.test(value);
    if (!valid) return { value: null, issues: [issue("error", "IMP-017", `Invalid ${field.label} format.`, original)] };
    if (field.type === "pincode" && value.startsWith("0")) issues.push(issue("warning", "IMP-121", "Indian PIN codes normally do not start with zero.", original));
    return { value, issues };
  }
  if (field.type === "email") {
    const value = raw.toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? { value, issues } : { value: null, issues: [issue("error", "IMP-018", "Enter a valid email address.", original)] };
  }
  if (field.type === "phone") {
    let digits = raw.replace(/\D/g, "");
    if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
    if (digits.length < 7 || digits.length > 15) return { value: null, issues: [issue("error", "IMP-019", "Phone number must contain 7 to 15 digits.", original)] };
    return { value: raw.startsWith("+") ? `+${digits}` : digits.length === 10 ? `+91${digits}` : `+${digits}`, issues };
  }
  if (field.type === "url") {
    const value = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try { new URL(value); return { value, issues }; } catch { return { value: null, issues: [issue("error", "IMP-020", "Enter a valid web address.", original)] }; }
  }
  if (field.type === "uom") {
    const aliases: Record<string, string> = { no: "NOS", nos: "NOS", "nos.": "NOS", pcs: "PCS", pieces: "PCS", kg: "KGS", kgs: "KGS", kilogram: "KGS", kilograms: "KGS", meter: "MTR", metre: "MTR", meters: "MTR", set: "SET", box: "BOX", ton: "TON", tonne: "TON", litre: "LTR", liter: "LTR" };
    const value = aliases[raw.toLowerCase()] ?? raw.toUpperCase();
    return /^[A-Z0-9]{2,5}$/.test(value) ? { value, issues } : { value: null, issues: [issue("error", "IMP-021", "Enter a valid unit of measure code.", original)] };
  }
  if (field.type === "incoterm") {
    const value = raw.toUpperCase();
    return ["EXW", "FCA", "FAS", "FOB", "CFR", "CIF", "CPT", "CIP", "DAP", "DPU", "DDP"].includes(value) ? { value, issues } : { value: null, issues: [issue("error", "IMP-022", "Enter a valid Incoterm code.", original)] };
  }
  if (["integer", "decimal", "money", "percent"].includes(field.type)) {
    const parsed = numericText(raw);
    if (!parsed) return { value: null, issues: [issue("error", "IMP-023", `Enter a valid ${field.label.toLowerCase()} number.`, original)] };
    let value = Number(parsed.text) * (parsed.negative ? -1 : 1);
    if (!Number.isFinite(value)) return { value: null, issues: [issue("error", "IMP-023", "Number is outside the supported range.", original)] };
    if (field.type === "integer" && !Number.isInteger(value)) return { value: null, issues: [issue("error", "IMP-024", "Whole numbers only for this field.", original)] };
    if (field.type === "percent" && parsed.percent === false && Math.abs(value) <= 1 && value !== 0) { value *= 100; issues.push(issue("warning", "IMP-122", "Interpreted the decimal fraction as a percent.", original)); }
    if (field.min !== undefined && value < field.min) return { value: null, issues: [issue("error", "IMP-025", `${field.label} must be at least ${field.min}.`, original)] };
    if (field.maxLength && String(value).length > field.maxLength) return { value: null, issues: [issue("error", "IMP-026", `${field.label} is too long.`, original)] };
    const scale = field.type === "integer" ? 0 : field.scale ?? 3;
    const output = roundedDecimal(String(Math.abs(value)), scale, value < 0);
    if (field.type !== "integer" && String(Math.abs(value)).split(".")[1]?.length > scale) issues.push(issue("info", "IMP-101", `Rounded to ${scale} decimal places.`, original));
    return { value: field.type === "integer" ? Number(output) : output, issues };
  }
  return { value: raw, issues };
}

export function isValidGSTIN(value: string): boolean {
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(value)) return false;
  const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let factor = 2, sum = 0;
  for (let index = value.length - 2; index >= 0; index -= 1) {
    const code = chars.indexOf(value[index]);
    if (code < 0) return false;
    const product = code * factor;
    sum += Math.floor(product / 36) + product % 36;
    factor = factor === 2 ? 1 : 2;
  }
  const check = (36 - (sum % 36)) % 36;
  return value.at(-1) === chars[check];
}

export function sanitizeSpreadsheetFormula(value: unknown): string {
  const text = String(value ?? "");
  return /^[=+@\-\t\r]/.test(text) ? `'${text}` : text;
}
