export function parseImportNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  let text = String(value ?? "").trim().replace(/[\s₹$€£¥]/g, "");
  if (!text) return null;
  const comma = text.lastIndexOf(","), dot = text.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) {
    text = comma > dot ? text.replace(/\./g, "").replace(",", ".") : text.replace(/,/g, "");
  } else if (comma >= 0) {
    const decimals = text.length - comma - 1;
    text = decimals > 0 && decimals <= 2 ? text.replace(",", ".") : text.replace(/,/g, "");
  }
  if (!/^-?\d+(?:\.\d+)?$/.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

/** Validate row-wise, then group valid item rows into one order per normalized PO number. */
export function groupImportRows(rows, read, normalizeDate = (value) => value, firstSourceRow = 1) {
  const groups = new Map();
  const errors = [];
  let lines = 0;
  rows.forEach((row, index) => {
    const lineNo = firstSourceRow + index;
    const value = (key) => String(read(row, key) ?? "").trim();
    const po = value("po"), customer = value("customer"), item = value("item"), quantity = parseImportNumber(read(row, "quantity"));
    if (!po && !customer && !item && !String(read(row, "quantity") ?? "").trim()) return;
    const rowErrors = [];
    if (!po) rowErrors.push("PO number is required");
    if (!customer) rowErrors.push("Customer is required");
    if (!item) rowErrors.push("Item description is required");
    if (quantity == null || quantity <= 0) rowErrors.push("Quantity must be a positive number");
    else if (!Number.isSafeInteger(quantity)) rowErrors.push("Quantity must be a whole number in this version");
    if (rowErrors.length) { errors.push({ row: lineNo, po, messages: rowErrors }); return; }
    const key = po.toLocaleUpperCase("en-US");
    let group = groups.get(key);
    if (!group) {
      group = { po, customer, supplier: value("supplier"), date: normalizeDate(read(row, "date")), lines: [], totalAmount: 0, netWeight: 0, grossWeight: 0, boxes: 0, sourceRowStart: lineNo, sourceRowEnd: lineNo };
      groups.set(key, group);
    }
    if (group.customer.toLocaleLowerCase("en-US") !== customer.toLocaleLowerCase("en-US")) {
      errors.push({ row: lineNo, po, messages: ["Rows for the same PO must have the same customer"] });
      return;
    }
    const supplier = value("supplier");
    if (group.supplier.toLocaleLowerCase("en-US") !== supplier.toLocaleLowerCase("en-US")) {
      errors.push({ row: lineNo, po, messages: ["Rows for the same PO must have the same supplier"] });
      return;
    }
    const line = { item, spec: value("spec"), quantity, netWeight: parseImportNumber(read(row, "netWeight")), grossWeight: parseImportNumber(read(row, "grossWeight")), totalAmount: parseImportNumber(read(row, "totalAmount")), marks: value("marks") };
    group.sourceRowEnd = lineNo;
    group.lines.push(line);
    group.totalAmount += line.totalAmount ?? 0;
    group.netWeight += line.netWeight ?? 0;
    group.grossWeight += line.grossWeight ?? 0;
    group.boxes += parseImportNumber(read(row, "boxes")) ?? 0;
    lines += 1;
  });
  return { orders: [...groups.values()].map((group) => ({ ...group, id: undefined, item: group.lines.map((line) => line.item).join("; "), spec: group.lines.map((line) => line.spec).filter(Boolean).join("; "), quantity: group.lines.reduce((sum, line) => sum + line.quantity, 0), totalAmount: group.totalAmount || "", netWeight: group.netWeight || "", grossWeight: group.grossWeight || "", boxes: group.boxes || "", marks: group.lines.map((line) => line.marks).filter(Boolean).join("; ") })), lines, errors };
}
