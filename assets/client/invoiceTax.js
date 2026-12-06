const powers = Array.from({length: 10}, (_, index) => 10n ** BigInt(index));

function scaled(value, places) {
  if (value == null || String(value).trim() === '') return null;
  const text = String(value).trim().replace(/,/g, '');
  const match = text.match(/^(\d+)(?:\.(\d+))?$/);
  if (!match) return null;
  const fraction = match[2] ?? '';
  let result = BigInt(match[1]) * powers[places] + BigInt((fraction.slice(0, places) || '').padEnd(places, '0') || '0');
  if (fraction.length > places && fraction[places] >= '5') result++;
  return result;
}

function divideRounded(numerator, denominator) {
  if (denominator <= 0n) return 0n;
  return (numerator + denominator / 2n) / denominator;
}

function money(value, places = 2) {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const base = powers[places];
  return `${negative ? '-' : ''}${absolute / base}${places ? `.${String(absolute % base).padStart(places, '0')}` : ''}`;
}

function stateFromGstin(value) {
  const gstin = String(value ?? '').trim().toUpperCase();
  return /^\d{2}[A-Z0-9]{13}$/.test(gstin) ? gstin.slice(0, 2) : '';
}

/** Tax is rounded per line in integer minor units; input money must be decimal strings or numbers. */
export function computeInvoiceTax(input) {
  const errors = [];
  const type = String(input.supplyType ?? 'export_lut');
  const currencyDecimals = Number.isInteger(input.currencyDecimals) ? input.currencyDecimals : 2;
  const exchangeRate = scaled(input.exchangeRate, 6);
  const invoiceDate = String(input.invoiceDate ?? '');
  const exportSupply = ['export_lut', 'export_igst', 'sez_lut', 'sez_igst'].includes(type);
  const lutSupply = ['export_lut', 'sez_lut'].includes(type);
  const igstSupply = ['export_igst', 'sez_igst'].includes(type);
  if (!['export_lut', 'export_igst', 'sez_lut', 'sez_igst', 'domestic'].includes(type)) errors.push('Choose a valid supply type.');
  if (exchangeRate == null || exchangeRate <= 0n) errors.push('Enter a positive exchange rate to INR.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate)) errors.push('Enter a valid invoice date.');
  if (!['manual', 'api', 'bank', 'customs'].includes(String(input.rateSource ?? ''))) errors.push('Choose the source for the exchange rate.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(input.rateDate ?? ''))) errors.push('Enter the exchange-rate date.');
  if (!Array.isArray(input.lines) || !input.lines.length) errors.push('Add at least one invoice line.');
  if (lutSupply) {
    if (!String(input.lutArn ?? '').trim()) errors.push('A LUT/ARN number is required for zero-rated supply.');
    if (input.lutValidFrom && invoiceDate < input.lutValidFrom) errors.push('The invoice date is before LUT validity.');
    if (input.lutValidTo && invoiceDate > input.lutValidTo) errors.push('The LUT is expired for this invoice date.');
  }
  let sameState = false;
  if (type === 'domestic') {
    if (!/^\d{2}[A-Z0-9]{13}$/.test(String(input.supplierGstin ?? '').trim().toUpperCase())) errors.push('Supplier GSTIN is required for domestic supply.');
    if (!/^\d{2}[A-Z0-9]{13}$/.test(String(input.customerGstin ?? '').trim().toUpperCase())) errors.push('Customer GSTIN is required for domestic supply.');
    const supplyState = String(input.placeOfSupplyState ?? '').trim().slice(0, 2);
    if (!/^\d{2}$/.test(supplyState)) errors.push('Enter the two-digit place-of-supply state code.');
    sameState = Boolean(supplyState && stateFromGstin(input.supplierGstin) === supplyState);
  }
  let foreignMinor = 0n;
  let taxableInrMinor = 0n;
  let taxInrMinor = 0n;
  const lineResults = [];
  for (const [index, line] of (Array.isArray(input.lines) ? input.lines : []).entries()) {
    if (exportSupply && !String(line.hsCode ?? '').trim()) errors.push(`Line ${index + 1}: HS code is required for exports.`);
    const quantity = scaled(line.quantity, 3);
    const rate = scaled(line.unitRate, currencyDecimals);
    let amount = scaled(line.amount, currencyDecimals);
    if (amount == null && quantity != null && rate != null) amount = divideRounded(quantity * rate, 1000n);
    if (amount == null || amount < 0n) { errors.push(`Line ${index + 1}: enter a valid line amount or quantity and rate.`); continue; }
    const taxableInr = exchangeRate == null ? 0n : divideRounded(amount * exchangeRate, powers[6]);
    const taxRate = scaled(line.taxRate ?? input.defaultTaxRate ?? '18', 2);
    if (taxRate == null || taxRate > 10000n) errors.push(`Line ${index + 1}: tax rate must be from 0 to 100%.`);
    const tax = lutSupply ? 0n : divideRounded(taxableInr * (taxRate ?? 0n), 10000n);
    foreignMinor += amount;
    taxableInrMinor += taxableInr;
    taxInrMinor += tax;
    lineResults.push({line: index + 1, amount: money(amount, currencyDecimals), taxableInr: money(taxableInr), taxRate: money(taxRate ?? 0n, 2), taxInr: money(tax)});
  }
  const cgstInrMinor = type === 'domestic' && sameState ? taxInrMinor / 2n : 0n;
  const sgstInrMinor = type === 'domestic' && sameState ? taxInrMinor - cgstInrMinor : 0n;
  const igstInrMinor = type === 'domestic' && sameState ? 0n : taxInrMinor;
  const foreignTaxMinor = exchangeRate && exchangeRate > 0n ? divideRounded(taxInrMinor * powers[6], exchangeRate) : 0n;
  return {
    valid: errors.length === 0, errors, supplyType: type, sameState,
    currencyDecimals, foreignAmount: money(foreignMinor, currencyDecimals), taxableInr: money(taxableInrMinor),
    igstInr: money(igstInrMinor), cgstInr: money(cgstInrMinor), sgstInr: money(sgstInrMinor),
    taxInr: money(taxInrMinor), taxInForeignCurrency: money(foreignTaxMinor, currencyDecimals),
    invoiceTotalInr: money(taxableInrMinor + taxInrMinor),
    lineResults, exchangeRate: exchangeRate == null ? '' : money(exchangeRate, 6),
    rateSource: String(input.rateSource ?? 'manual'), rateDate: String(input.rateDate ?? ''),
    lutArn: lutSupply ? String(input.lutArn ?? '') : '',
    roundingRule: 'Each line is rounded to currency minor units and INR paise before summation.',
  };
}

export { money as formatMinorUnits };
