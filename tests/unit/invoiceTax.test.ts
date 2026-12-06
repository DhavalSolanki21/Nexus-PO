import { describe, expect, it } from 'vitest';
import { computeInvoiceTax } from '../../assets/client/invoiceTax.js';

const line = { quantity: '1000', unitRate: '10', hsCode: '848310' };
const rateContext = { invoiceDate: '2026-12-01', rateDate: '2026-12-01', rateSource: 'manual' };

describe('computeInvoiceTax', () => {
  it('computes export IGST per line in INR paise', () => {
    const result = computeInvoiceTax({ ...rateContext, supplyType: 'export_igst', exchangeRate: '84', rateSource: 'customs', lines: [line] });
    expect(result.valid).toBe(true);
    expect(result.foreignAmount).toBe('10000.00');
    expect(result.taxableInr).toBe('840000.00');
    expect(result.igstInr).toBe('151200.00');
    expect(result.invoiceTotalInr).toBe('991200.00');
  });

  it('zero rates export under LUT and requires an ARN', () => {
    const result = computeInvoiceTax({ ...rateContext, supplyType: 'export_lut', exchangeRate: '84', lutArn: 'AD270426000001', lines: [line] });
    expect(result.taxInr).toBe('0.00');
    expect(result.invoiceTotalInr).toBe('840000.00');
    expect(computeInvoiceTax({ ...rateContext, supplyType: 'export_lut', exchangeRate: '84', lines: [line] }).valid).toBe(false);
  });

  it('splits intra-state domestic tax into CGST and SGST', () => {
    const result = computeInvoiceTax({ ...rateContext, supplyType: 'domestic', exchangeRate: '1', supplierGstin: '27ABCDE1234F1Z5', customerGstin: '27ABCDE1234F1Z5', placeOfSupplyState: '27', lines: [{ amount: '100000', taxRate: '18' }] });
    expect(result.cgstInr).toBe('9000.00');
    expect(result.sgstInr).toBe('9000.00');
    expect(result.invoiceTotalInr).toBe('118000.00');
  });

  it('applies inter-state domestic IGST', () => {
    const result = computeInvoiceTax({ ...rateContext, supplyType: 'domestic', exchangeRate: '1', supplierGstin: '27ABCDE1234F1Z5', customerGstin: '29ABCDE1234F1Z5', placeOfSupplyState: '29', lines: [{ amount: '100000', taxRate: '18' }] });
    expect(result.igstInr).toBe('18000.00');
    expect(result.invoiceTotalInr).toBe('118000.00');
  });
});
