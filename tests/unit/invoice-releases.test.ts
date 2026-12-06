import { describe, expect, it } from "vitest";
import { buildInvoiceFromReleases } from "../../assets/client/invoiceReleases.js";

const order = {
  id: "po-1",
  quantity: 100,
  netWeight: 500,
  grossWeight: 550,
  lines: [
    { lineNo: 1, item: "Part A", quantity: 60, unitRate: "2.50", netWeight: 300, grossWeight: 330, marks: "A" },
    { lineNo: 2, item: "Part B", quantity: 40, unitRate: "5.00", netWeight: 200, grossWeight: 220, marks: "B" },
  ],
};

describe("invoice release selection", () => {
  it("builds invoice rows and weights from only the selected saved releases", () => {
    const first = { id: "r-1", orderId: "po-1", quantity: 40, createdAt: "2026-12-01", lines: [
      { lineNo: 1, quantity: 30, netWeight: 150, grossWeight: 165 },
      { lineNo: 2, quantity: 10, netWeight: 50, grossWeight: 55 },
    ] };
    const second = { id: "r-2", orderId: "po-1", quantity: 60, createdAt: "2026-12-02", lines: [
      { lineNo: 1, quantity: 30, netWeight: 150, grossWeight: 165 },
      { lineNo: 2, quantity: 30, netWeight: 150, grossWeight: 165 },
    ] };
    const result = buildInvoiceFromReleases(order, [first, second], ["r-2"]);
    expect(result).toMatchObject({ quantity: 60, netWeightKg: 300, grossWeightKg: 330, amount: 225 });
    expect(result.invoiceLines.map(({ item, quantity, amount }) => ({ item, quantity, amount }))).toEqual([
      { item: "Part A", quantity: 30, amount: 75 },
      { item: "Part B", quantity: 30, amount: 150 },
    ]);
  });

  it("excludes voided releases and allocates legacy release quantities FIFO", () => {
    const legacy = { id: "r-1", orderId: "po-1", quantity: 70, date: "2026-12-01" };
    const voided = { id: "r-2", orderId: "po-1", quantity: 30, voidedAt: "2026-12-02", date: "2026-12-02" };
    const result = buildInvoiceFromReleases(order, [legacy, voided], ["r-1", "r-2"]);
    expect(result).toMatchObject({ quantity: 70, netWeightKg: 350, grossWeightKg: 385, amount: 200 });
    expect(result.invoiceLines.map((line) => line.quantity)).toEqual([60, 10]);
  });

  it("preserves sixty invoice rows for the multi-page print layout", () => {
    const manyLines = Array.from({ length: 60 }, (_, index) => ({ lineNo: index + 1, item: `Demo item ${index + 1}`, quantity: 1, unitRate: "12.50", netWeight: 1, grossWeight: 1.1 }));
    const manyOrder = { id: "po-60", quantity: 60, lines: manyLines };
    const manyRelease = { id: "r-60", orderId: "po-60", quantity: 60, lines: manyLines.map((line) => ({ lineNo: line.lineNo, quantity: 1, netWeight: 1, grossWeight: 1.1 })) };
    const result = buildInvoiceFromReleases(manyOrder, [manyRelease], ["r-60"]);
    expect(result.invoiceLines).toHaveLength(60);
    expect(result).toMatchObject({ quantity: 60, netWeightKg: 60, grossWeightKg: 66, amount: 750 });
  });

  it("normalizes blank and comma-formatted generator values before document rendering", () => {
    const formattedOrder = { id: "po-formatted", quantity: "1,000", lines: [{ lineNo: 1, item: "Formatted quantity", quantity: "1,000", unitRate: "1,234.50", netWeight: "500", grossWeight: "550" }] };
    const formattedRelease = { id: "r-formatted", orderId: "po-formatted", quantity: 1000, lines: [{ lineNo: 1, quantity: "1,000", netWeight: "500", grossWeight: "550" }] };
    const result = buildInvoiceFromReleases(formattedOrder, [formattedRelease], ["r-formatted"]);
    expect(result).toMatchObject({ quantity: 1000, netWeightKg: 500, grossWeightKg: 550, amount: 1234500 });
    expect(buildInvoiceFromReleases(formattedOrder, [], []).quantity).toBe(0);
  });
});
