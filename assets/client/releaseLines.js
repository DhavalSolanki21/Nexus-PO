function orderLineNumber(line, index) {
  return Number(line.lineNo) || index + 1;
}

export function availableForOrderLine(lineNo, orderLines, releases, orderId) {
  const lines = orderLines.map((line, index) => ({ ...line, lineNo: orderLineNumber(line, index) }));
  const target = lines.find((line) => line.lineNo === Number(lineNo));
  if (!target) return 0;
  const active = releases.filter((release) => release.orderId === orderId && !release.voidedAt);
  const specified = active.reduce((sum, release) => sum + (Array.isArray(release.lines)
    ? release.lines.filter((line) => Number(line.lineNo) === target.lineNo).reduce((n, line) => n + Number(line.quantity || 0), 0)
    : 0), 0);
  const legacyTotal = active.filter((release) => !Array.isArray(release.lines) || !release.lines.length)
    .reduce((sum, release) => sum + Number(release.quantity || 0), 0);
  const priorCapacity = lines.filter((line) => line.lineNo < target.lineNo).reduce((sum, line) => sum + Number(line.quantity || 0), 0);
  const legacyAllocated = Math.min(Number(target.quantity || 0), Math.max(0, legacyTotal - priorCapacity));
  return Math.max(0, Number(target.quantity || 0) - specified - legacyAllocated);
}

export function validateReleaseLines(selected, orderLines, releases, orderId) {
  const errors = [];
  const seen = new Set();
  let total = 0;
  for (const line of selected) {
    const lineNo = Number(line.lineNo), quantity = Number(line.quantity);
    if (!Number.isSafeInteger(lineNo) || lineNo < 1 || seen.has(lineNo)) { errors.push(`Line ${lineNo || '?'} is invalid or duplicated.`); continue; }
    seen.add(lineNo);
    if (!Number.isSafeInteger(quantity) || quantity < 1) { errors.push(`Line ${lineNo} quantity must be a positive whole number.`); continue; }
    const available = availableForOrderLine(lineNo, orderLines, releases, orderId);
    if (quantity > available) errors.push(`Line ${lineNo} has only ${available} units available.`);
    total += quantity;
  }
  if (!selected.length) errors.push('Enter at least one release line.');
  return { valid: errors.length === 0, errors, total };
}
