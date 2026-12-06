function numeric(value) {
  if (value == null || String(value).trim() === "") return null;
  const parsed = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function normalizedLines(order) {
  const lines = Array.isArray(order.lines) && order.lines.length
    ? order.lines
    : [{ item: order.item, spec: order.spec, quantity: order.quantity, unitRate: order.unitRate, lineAmount: order.totalAmount, netWeight: order.netWeight, grossWeight: order.grossWeight, marks: order.marks }];
  const normalized = lines.map((line, index) => ({ ...line, lineNo: Number(line.lineNo ?? line.line_no ?? index + 1), quantity: numeric(line.quantity) ?? 0 }));
  for (const [field, orderField] of [["netWeight", "netWeight"], ["grossWeight", "grossWeight"]]) {
    const missing = normalized.filter((line) => numeric(line[field] ?? line[`${field}_kg`]) == null);
    const total = numeric(order[orderField]);
    const missingQuantity = missing.reduce((sum, line) => sum + line.quantity, 0);
    const knownTotal = normalized.reduce((sum, line) => sum + (numeric(line[field] ?? line[`${field}_kg`]) ?? 0), 0);
    if (total != null && missingQuantity > 0) for (const line of missing) line[field] = Math.max(0, total - knownTotal) * line.quantity / missingQuantity;
  }
  return normalized;
}

/** Build immutable invoice line and weight snapshots from the selected saved releases. */
export function buildInvoiceFromReleases(order, releases, selectedReleaseIds = []) {
  const lines = normalizedLines(order);
  const allocations = new Map();
  const active = releases.filter((release) => release.orderId === order.id && !release.voidedAt)
    .sort((a, b) => String(a.createdAt ?? a.date ?? "").localeCompare(String(b.createdAt ?? b.date ?? "")));
  const selected = new Set(selectedReleaseIds);
  const selectedTotals = new Map();

  const add = (release, line, quantity, netWeight, grossWeight) => {
    const prior = allocations.get(line.lineNo) ?? 0;
    allocations.set(line.lineNo, prior + quantity);
    if (!selected.has(release.id)) return;
    const entry = selectedTotals.get(line.lineNo) ?? { line, quantity: 0, netWeight: 0, grossWeight: 0, hasNet: false, hasGross: false };
    entry.quantity += quantity;
    const net = numeric(netWeight);
    const gross = numeric(grossWeight);
    if (net != null) { entry.netWeight += net; entry.hasNet = true; }
    if (gross != null) { entry.grossWeight += gross; entry.hasGross = true; }
    selectedTotals.set(line.lineNo, entry);
  };

  for (const release of active) {
    if (Array.isArray(release.lines) && release.lines.length) {
      for (const part of release.lines) {
        const line = lines.find((item) => item.lineNo === Number(part.lineNo));
        const quantity = numeric(part.quantity);
        if (!line || quantity == null || quantity <= 0) continue;
        const ratio = line.quantity ? quantity / line.quantity : 0;
        add(release, line, quantity, part.netWeight ?? (numeric(line.netWeight) == null ? null : numeric(line.netWeight) * ratio), part.grossWeight ?? (numeric(line.grossWeight) == null ? null : numeric(line.grossWeight) * ratio));
      }
      continue;
    }
    let remaining = numeric(release.quantity) ?? 0;
    for (const line of lines) {
      if (remaining <= 0) break;
      const prior = allocations.get(line.lineNo) ?? 0;
      const take = Math.min(remaining, Math.max(0, line.quantity - prior));
      if (!take) continue;
      const ratio = line.quantity ? take / line.quantity : 0;
      add(release, line, take, numeric(line.netWeight) == null ? null : numeric(line.netWeight) * ratio, numeric(line.grossWeight) == null ? null : numeric(line.grossWeight) * ratio);
      remaining -= take;
    }
  }

  const invoiceLines = [...selectedTotals.values()].map(({ line, quantity, netWeight, grossWeight, hasNet, hasGross }) => {
    const orderRate = numeric(order.unitRate) ?? (numeric(order.totalAmount) != null && numeric(order.quantity) ? numeric(order.totalAmount) / numeric(order.quantity) : null);
    const rate = numeric(line.unitRate ?? line.unit_rate) ?? (numeric(line.lineAmount ?? line.line_amount) != null && line.quantity ? numeric(line.lineAmount ?? line.line_amount) / line.quantity : orderRate);
    return {
      lineNo: line.lineNo,
      item: String(line.item ?? line.item_description ?? order.item ?? ""),
      spec: String(line.spec ?? line.specification ?? ""),
      hsCode: String(line.hsCode ?? line.hs_code ?? ""),
      marks: String(line.marks ?? ""),
      quantity,
      quantityUnit: String(line.quantityUnit ?? line.quantity_unit ?? "units"),
      netWeight: hasNet ? Number(netWeight.toFixed(3)) : null,
      grossWeight: hasGross ? Number(grossWeight.toFixed(3)) : null,
      rate,
      amount: rate == null ? null : Math.round(quantity * rate * 100) / 100,
    };
  }).filter((line) => line.quantity > 0);

  return {
    invoiceLines,
    quantity: invoiceLines.reduce((sum, line) => sum + line.quantity, 0),
    netWeightKg: invoiceLines.every((line) => line.netWeight != null) ? Number(invoiceLines.reduce((sum, line) => sum + line.netWeight, 0).toFixed(3)) : null,
    grossWeightKg: invoiceLines.every((line) => line.grossWeight != null) ? Number(invoiceLines.reduce((sum, line) => sum + line.grossWeight, 0).toFixed(3)) : null,
    amount: invoiceLines.every((line) => line.amount != null) ? Number(invoiceLines.reduce((sum, line) => sum + line.amount, 0).toFixed(2)) : null,
  };
}
