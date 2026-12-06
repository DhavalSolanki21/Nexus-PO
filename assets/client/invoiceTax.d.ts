export interface InvoiceTaxResult {
  valid: boolean;
  errors: string[];
  supplyType: string;
  sameState: boolean;
  currencyDecimals: number;
  foreignAmount: string;
  taxableInr: string;
  igstInr: string;
  cgstInr: string;
  sgstInr: string;
  taxInr: string;
  taxInForeignCurrency: string;
  invoiceTotalInr: string;
  lineResults: Array<{ line: number; amount: string; taxableInr: string; taxRate: string; taxInr: string }>;
  exchangeRate: string;
  rateSource: string;
  rateDate: string;
  lutArn: string;
  roundingRule: string;
}
export function computeInvoiceTax(input: Record<string, unknown>): InvoiceTaxResult;
export function formatMinorUnits(value: bigint, places?: number): string;
