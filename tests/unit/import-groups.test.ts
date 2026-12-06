import { describe, expect, it } from "vitest";
import { groupImportRows, parseImportNumber } from "../../shared/import/groupOrders.js";

describe("grouped PO spreadsheet import", () => {
  it("groups multiple item rows by trimmed case-insensitive PO number", () => {
    const rows = [
      { po: " PO-7 ", customer: "Acme", item: "Bolt", quantity: "10", totalAmount: "100" },
      { po: "po-7", customer: "Acme", item: "Nut", quantity: "15", totalAmount: "75" },
    ];
    const result = groupImportRows(rows, (row, key) => (row as Record<string, unknown>)[key]);
    expect(result.errors).toEqual([]);
    expect(result.orders).toHaveLength(1);
    expect(result.orders[0]).toMatchObject({ po: "PO-7", quantity: 25, totalAmount: 175 });
    expect(result.orders[0].lines).toHaveLength(2);
  });
  it("parses Indian and European decimal formats", () => {
    expect(parseImportNumber("1,234.50")).toBe(1234.5);
    expect(parseImportNumber("1.234,50")).toBe(1234.5);
    expect(parseImportNumber("1,25")).toBe(1.25);
    expect(parseImportNumber("1,234")).toBe(1234);
  });
  it("returns row-level validation messages without failing other rows", () => {
    const result = groupImportRows([{ po: "P1", customer: "Acme", item: "A", quantity: "5" }, { po: "P2", customer: "", item: "B", quantity: "-1" }], (row, key) => (row as Record<string, unknown>)[key]);
    expect(result.orders).toHaveLength(1);
    expect(result.errors).toMatchObject([{ row: 2, messages: ["Customer is required", "Quantity must be a positive number"] }]);
  });
  it("tracks original spreadsheet row ranges for resumed chunks", () => {
    const rows = [
      { po: "P-1", customer: "Acme", item: "Bolt", quantity: "2" },
      { po: "P-1", customer: "Acme", item: "Nut", quantity: "3" },
    ];
    const result = groupImportRows(rows, (row, key) => (row as Record<string, unknown>)[key], undefined, 2);
    expect(result.orders[0]).toMatchObject({ sourceRowStart: 2, sourceRowEnd: 3 });
  });
  it("reports fractional quantities before the legacy integer database rejects a chunk", () => {
    const result = groupImportRows([{ po: "P1", customer: "Acme", item: "A", quantity: "1.25" }], (row, key) => (row as Record<string, unknown>)[key]);
    expect(result.orders).toHaveLength(0);
    expect(result.errors[0].messages).toContain("Quantity must be a whole number in this version");
  });
  it.each([10, 500, 5000])("groups %i item rows without losing line records", (count) => {
    const rows = Array.from({ length: count }, (_, index) => ({ po: `P-${index}`, customer: "Acme", item: `Item ${index}`, quantity: "1" }));
    const result = groupImportRows(rows, (row, key) => (row as Record<string, unknown>)[key]);
    expect(result.errors).toHaveLength(0);
    expect(result.orders).toHaveLength(count);
    expect(result.lines).toBe(count);
  });
});
