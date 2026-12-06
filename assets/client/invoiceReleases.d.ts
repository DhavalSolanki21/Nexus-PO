export interface InvoiceReleaseLine {
  lineNo: number;
  item: string;
  spec: string;
  hsCode: string;
  marks: string;
  quantity: number;
  quantityUnit: string;
  netWeight: number | null;
  grossWeight: number | null;
  rate: number | null;
  amount: number | null;
}

export function buildInvoiceFromReleases(
  order: Record<string, unknown> & { id: string },
  releases: Array<Record<string, unknown> & { id: string; orderId: string; quantity: number }>,
  selectedReleaseIds?: string[],
): {
  invoiceLines: InvoiceReleaseLine[];
  quantity: number;
  netWeightKg: number | null;
  grossWeightKg: number | null;
  amount: number | null;
};
