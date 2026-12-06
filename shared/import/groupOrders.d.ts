export function parseImportNumber(value: unknown): number | null;
export function groupImportRows<T>(rows: T[], read: (row: T, key: string) => unknown, normalizeDate?: (value: unknown) => string, firstSourceRow?: number): {
  orders: Array<Record<string, unknown> & { sourceRowStart?: number; sourceRowEnd?: number }>;
  lines: number;
  errors: Array<{ row: number; po: string; messages: string[] }>;
};
