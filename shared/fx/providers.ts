export function parseEcbRates(xml: string): { date: string; rates: Record<string, string> } {
  const date = xml.match(/<Cube\s+time="(\d{4}-\d{2}-\d{2})"/)?.[1];
  const usd = Number(xml.match(/<Cube\s+currency="USD"\s+rate="([\d.]+)"/)?.[1]);
  if (!date || !Number.isFinite(usd) || usd <= 0) throw new Error("provider_invalid_response");
  const rates: Record<string, string> = { USD: "1", EUR: String(1 / usd) };
  for (const match of xml.matchAll(/<Cube\s+currency="([A-Z]{3})"\s+rate="([\d.]+)"/g)) {
    const value = Number(match[2]);
    if (Number.isFinite(value) && value > 0) rates[match[1]] = String(value / usd);
  }
  return { date, rates };
}

export async function fetchWithFallback<T, P extends string>(providers: readonly P[], load: (provider: P) => Promise<T>) {
  let lastError: unknown;
  for (const provider of providers) {
    try { return { provider, data: await load(provider) }; }
    catch (error) { lastError = error; }
  }
  throw lastError ?? new Error("provider_unavailable");
}
