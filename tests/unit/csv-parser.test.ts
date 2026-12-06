import { describe, expect, it } from "vitest";
import { parseCsv } from "../../assets/client/csvParser.js";

describe("CSV import parsing", () => {
  it("handles UTF-8 BOM, semicolon delimiters, and quoted commas", () => {
    expect(parseCsv('\uFEFFPO;Customer;Item\r\nP-1;Acme;"Bolt, M8"')).toEqual([
      ["PO", "Customer", "Item"],
      ["P-1", "Acme", "Bolt, M8"],
    ]);
  });

  it("handles escaped quotes, quoted line breaks, and blank rows", () => {
    expect(parseCsv('PO,Item,Note\nP-1,"Part ""A""","Line one\nLine two"\n,,\n')).toEqual([
      ["PO", "Item", "Note"],
      ["P-1", 'Part "A"', "Line one\nLine two"],
    ]);
  });
});
