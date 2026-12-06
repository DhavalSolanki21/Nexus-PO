export function parseEcbRates(xml: string): { date: string; rates: Record<string, string> };
export function fetchWithFallback<T, P extends string>(providers: readonly P[], load: (provider: P) => Promise<T>): Promise<{ provider: P; data: T }>;
