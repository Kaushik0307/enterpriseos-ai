export type Currency = 'INR' | 'USD' | 'EUR';

export function fail(status: number, message: string): never {
  throw Object.assign(new Error(message), { status });
}

export function text(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string') fail(400, `${label} is required.`);
  const normalized = value.trim();
  if (!normalized || normalized.length > max) fail(400, `Enter a ${label} of 1 to ${max} characters.`);
  return normalized;
}

export function quantity(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 100000) {
    fail(400, 'Quantity must be a whole number between 1 and 100,000.');
  }
  return value;
}

export function reference(value: unknown): string {
  const normalized = text(value, 'supplier reference', 60).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9/. _-]*$/.test(normalized)) {
    fail(400, 'Use letters, digits, spaces, periods, slashes, underscores or hyphens in the reference.');
  }
  return normalized;
}

export function currency(value: unknown): Currency {
  if (value === 'INR' || value === 'USD' || value === 'EUR') return value;
  return fail(400, 'Currency must be INR, USD or EUR.');
}

export function toMinor(value: unknown): bigint {
  const match = typeof value === 'string' || typeof value === 'number'
    ? /^(\d{1,11})(?:\.(\d{1,2}))?$/.exec(String(value))
    : null;
  if (!match) fail(400, 'Enter a non-negative amount with at most two decimal places.');
  return BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'));
}

export function money(amount: bigint): string {
  if (amount > 9999999999999n) fail(400, 'The total exceeds the supported precision.');
  return `${amount / 100n}.${String(amount % 100n).padStart(2, '0')}`;
}

export function claim(userAttribute: unknown): string | undefined {
  const value = Array.isArray(userAttribute) && userAttribute.length === 1 ? userAttribute[0] : userAttribute;
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function lines<T>(value: T[]): T[] {
  if (!Array.isArray(value) || !value.length || value.length > 25) fail(400, 'Provide between 1 and 25 line items.');
  return value;
}

export function distinct(ids: string[]): void {
  if (new Set(ids).size !== ids.length) fail(400, 'Each order line may appear only once.');
}

export type OrderLine = { ID: string; position: number; description: string; quantity: number; unitPrice: string };
export type InvoiceLine = { orderLine: string; quantity: number; unitPrice: string };

export function matchInvoice(
  order: { currency: Currency; total: string },
  orderLines: OrderLine[],
  receipts: Map<string, number>,
  invoice: { currency: Currency; declaredTotal: string; lines: InvoiceLine[] },
): string[] {
  const issues: string[] = [];
  const billedLines = new Map(invoice.lines.map(line => [line.orderLine, line]));
  const sum = invoice.lines.reduce((total, line) => total + toMinor(line.unitPrice) * BigInt(line.quantity), 0n);
  if (invoice.currency !== order.currency) issues.push('Invoice currency differs from the order.');
  if (toMinor(invoice.declaredTotal) !== sum) issues.push('Invoice total differs from the sum of its lines.');
  if (sum !== toMinor(order.total)) issues.push('Billed value differs from the order total.');
  for (const ordered of orderLines) {
    const billed = billedLines.get(ordered.ID);
    if (!billed) {
      issues.push(`Line ${ordered.position}: order line is missing from the invoice.`);
      continue;
    }
    if (billed.quantity !== ordered.quantity) issues.push(`Line ${ordered.position}: billed quantity differs from the order.`);
    if (billed.quantity > (receipts.get(ordered.ID) ?? 0)) issues.push(`Line ${ordered.position}: billed units exceed received units.`);
    if (toMinor(billed.unitPrice) !== toMinor(ordered.unitPrice)) issues.push(`Line ${ordered.position}: billed unit price differs from the order.`);
  }
  return issues;
}
