import { describe, expect, it } from "vitest";
import { getImportTarget } from "../../shared/import/fieldRegistry";
import { autoMapFields, isValidGSTIN, normalizeHeader, normalizeImportValue, sanitizeSpreadsheetFormula } from "../../shared/import/normalize";

const salesFields = getImportTarget("sales_orders")!.fields;
const field = (key: string) => salesFields.find((entry) => entry.key === key)!;

describe("smart import header matching", () => {
  it("auto maps the common buyer PO sheet headers without reusing columns", () => {
    const headers = ["PO No.", "Dt", "Part No.", "Qty Reqd", "Rate (USD)"];
    const rows = [["4500012345", "04-12-2026", "AC-77", "500", "12.50"]];
    const mapping = autoMapFields(salesFields, headers, rows);
    const byKey = Object.fromEntries(mapping.map((entry) => [entry.fieldKey, entry]));
    expect(byKey.customer_po_number.columnIndex).toBe(0);
    expect(byKey.order_date.columnIndex).toBe(1);
    expect(byKey.customer_part_number.columnIndex).toBe(2);
    expect(byKey.quantity.columnIndex).toBe(3);
    expect(new Set(mapping.map((entry) => entry.columnIndex).filter((value) => value != null)).size).toBe(5);
  });

  it("normalizes abbreviations and punctuation consistently", () => {
    expect(normalizeHeader("Qty Reqd")).toBe("quantity required");
    expect(normalizeHeader("GST No.")).toBe("gstin");
    expect(normalizeHeader("P.O. #")).toBe("purchase order number");
  });
});

describe("number normalisation", () => {
  it.each([
    ["1,23,456.50", "123456.500"], ["123,456.50", "123456.500"], ["1,200", "1200.000"],
    ["1200.0", "1200.000"], ["1.2E+3", "1200.000"], ["500", "500.000"],
  ])("normalizes decimal input %s", (input, expected) => {
    expect(normalizeImportValue(field("quantity"), input).value).toBe(expected);
  });

  it("normalizes rupee money and accounting parentheses", () => {
    const price = { ...field("unit_rate"), min: -10000 };
    expect(normalizeImportValue(price, "₹ 500").value).toBe("500.00");
    expect(normalizeImportValue(price, "(200)").value).toBe("-200.00");
  });

  it("rejects non-numeric and negative quantities", () => {
    expect(normalizeImportValue(field("quantity"), "five").issues[0].severity).toBe("error");
    expect(normalizeImportValue(field("quantity"), "-1").issues[0].severity).toBe("error");
  });

  it("rounds using the field scale and reports the adjustment", () => {
    const result = normalizeImportValue(field("quantity"), "1.23456");
    expect(result.value).toBe("1.235");
    expect(result.issues.some((entry) => entry.code === "IMP-101")).toBe(true);
  });

  it("normalizes a fractional percentage and flags the interpretation", () => {
    const percent = { ...field("quantity"), key: "discount", type: "percent" as const, min: 0, scale: 2 };
    const result = normalizeImportValue(percent, "0.18");
    expect(result.value).toBe("18.00");
    expect(result.issues.some((entry) => entry.code === "IMP-122")).toBe(true);
  });
});

describe("dates and identifiers", () => {
  it.each([
    ["2026-12-04", "2026-12-04"], ["04-12-2026", "2026-12-04"], ["04/12/2026", "2026-12-04"],
    ["4-Dec-2026", "2026-12-04"], [45630, "2024-12-04"], ["45630", "2024-12-04"],
  ])("normalizes date %s", (input, expected) => {
    const result = normalizeImportValue(field("order_date"), input);
    expect(result.value).toBe(expected);
  });

  it("flags ambiguous dates and rejects impossible dates", () => {
    expect(normalizeImportValue(field("order_date"), "04-05-2026").issues[0].severity).toBe("warning");
    expect(normalizeImportValue(field("order_date"), "31-02-2026").issues[0].severity).toBe("error");
  });

  it("rejects scientific notation for long identifiers", () => {
    const result = normalizeImportValue(field("customer_po_number"), "1.23457E+14");
    expect(result.issues[0].code).toBe("IMP-007");
  });

  it("validates GSTIN checksum and other identifiers", () => {
    expect(isValidGSTIN("27AAPFU0939F1ZV")).toBe(true);
    expect(isValidGSTIN("27AAPFU0939F1ZA")).toBe(false);
    expect(normalizeImportValue({ ...field("customer_po_number"), type: "pan" }, "ABCDE1234F").value).toBe("ABCDE1234F");
  });

  it("keeps text identifiers as text and protects spreadsheet formulas in exports", () => {
    expect(normalizeImportValue(field("customer_po_number"), "0000456").value).toBe("0000456");
    expect(sanitizeSpreadsheetFormula("=HYPERLINK(\"x\")")).toBe("'=HYPERLINK(\"x\")");
  });
});
