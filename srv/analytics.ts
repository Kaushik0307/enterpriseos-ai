import cds, { type Transaction } from '@sap/cds';
import { fail, toMinor } from './rules';

const { SELECT } = cds.ql;
const day = 86400000;
const maxRows = 10000;

type Order = { createdAt: string; status: string; currency: string; supplier_ID: string; total: string };
type Invoice = { status: string; currency: string; declaredTotal: string };

function utcDay(input: string): number {
  const timestamp = Date.parse(`${input}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input) || !Number.isFinite(timestamp) ||
      new Date(timestamp).toISOString().slice(0, 10) !== input) fail(400, 'Use a valid calendar date.');
  return timestamp;
}

function decimal(value: bigint): string {
  return `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;
}

function increment(map: Map<string, bigint>, key: string, amount: bigint) {
  map.set(key, (map.get(key) ?? 0n) + amount);
}

export async function procurementAnalytics(
  tx: Transaction, organization: string, from: string, through: string, supplierID?: string,
) {
  const start = utcDay(from);
  const days = (utcDay(through) - start) / day + 1;
  if (days < 1 || days > 366) fail(400, 'Select a date range of 1 to 366 days.');
  const value = (ms: number) => new Date(ms).toISOString();
  const period = [
    { ref: ['createdAt'] }, '>=', { val: value(start) },
    'and', { ref: ['createdAt'] }, '<', { val: value(start + days * day) },
  ];
  const scope = supplierID ? { organization, supplier_ID: supplierID } : { organization };
  async function records<T>(entity: string, fields: string[]): Promise<T[]> {
    const query = SELECT.from(entity).columns(...fields).where(scope).and(period).limit(maxRows + 1);
    const rows = await tx.run(query) as T[];
    if (rows.length > maxRows) fail(422, 'Narrow the report date range or choose a supplier.');
    return rows;
  }
  const requests = await records<{ status: string }>('enterpriseos.Requisitions', ['status']);
  const orders = await records<Order>('enterpriseos.PurchaseOrders', ['createdAt', 'status', 'currency', 'supplier_ID', 'total']);
  const invoices = await records<Invoice>('enterpriseos.Invoices', ['status', 'currency', 'declaredTotal']);
  const suppliers = await tx.run(SELECT.from('enterpriseos.Suppliers').columns('ID', 'name').where({ organization })) as
    { ID: string; name: string }[];
  const names = new Map(suppliers.map(supplier => [supplier.ID, supplier.name]));
  const committed = new Map<string, bigint>();
  const trend = new Map<string, bigint>();
  const supplierSpend = new Map<string, bigint>();
  const matched = new Map<string, bigint>();
  const exceptions = new Map<string, bigint>();
  for (const order of orders) {
    const amount = toMinor(order.total);
    increment(committed, order.currency, amount);
    increment(trend, `${String(order.createdAt).slice(0, 7)}|${order.currency}`, amount);
    increment(supplierSpend, `${order.supplier_ID}|${order.currency}`, amount);
  }
  for (const invoice of invoices) {
    increment(invoice.status === 'MATCHED' ? matched : exceptions, invoice.currency, toMinor(invoice.declaredTotal));
  }
  return {
    requisitions: requests.length,
    pendingApprovals: requests.filter(row => row.status === 'SUBMITTED').length,
    approvedRequisitions: requests.filter(row => ['APPROVED', 'ORDERED'].includes(row.status)).length,
    rejectedRequisitions: requests.filter(row => row.status === 'REJECTED').length,
    purchaseOrders: orders.length,
    receivedOrders: orders.filter(row => ['RECEIVED', 'CLOSED'].includes(row.status)).length,
    invoiceCount: invoices.length,
    matchedInvoices: invoices.filter(row => row.status === 'MATCHED').length,
    invoiceExceptions: invoices.filter(row => row.status === 'EXCEPTION').length,
    currencies: [...new Set([...committed.keys(), ...matched.keys(), ...exceptions.keys()])].sort().map(currency => ({
      currency, committedValue: decimal(committed.get(currency) ?? 0n),
      matchedValue: decimal(matched.get(currency) ?? 0n), exceptionValue: decimal(exceptions.get(currency) ?? 0n),
    })),
    monthly: [...trend.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([key, amount]) => {
      const [month, currency] = key.split('|');
      return { month, currency, amount: decimal(amount) };
    }),
    suppliers: [...supplierSpend.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([key, amount]) => {
      const [supplier, currency] = key.split('|');
      return { supplier, name: names.get(supplier) ?? supplier, currency, amount: decimal(amount) };
    }),
  };
}
