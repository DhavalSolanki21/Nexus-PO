export interface OrderLine { lineNo?: number; quantity: number; [key: string]: unknown }
export interface ReleaseLine { lineNo: number; quantity: number }
export interface ExistingRelease { orderId: string; quantity: number; lines?: ReleaseLine[]; voidedAt?: string }
export function availableForOrderLine(lineNo: number, orderLines: OrderLine[], releases: ExistingRelease[], orderId: string): number;
export function validateReleaseLines(selected: ReleaseLine[], orderLines: OrderLine[], releases: ExistingRelease[], orderId: string): { valid: boolean; errors: string[]; total: number };
