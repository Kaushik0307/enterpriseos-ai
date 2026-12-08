import { createHash } from 'node:crypto';
import cds, { type Request, type Transaction } from '@sap/cds';
import { fail } from './rules';

const { SELECT, INSERT, UPDATE } = cds.ql;
const commands = 'enterpriseos.CommandReceipts';

function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function ordered(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(ordered);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => [key, ordered(item)]));
  }
  return value;
}

export async function idempotent(
  request: Request, organization: string, tx: Transaction, run: () => unknown,
): Promise<unknown> {
  const key = request.headers?.['idempotency-key'];
  if (key === undefined) return run();
  if (typeof key !== 'string' || !/^[A-Za-z0-9._-]{8,128}$/.test(key)) fail(400, 'Invalid Idempotency-Key.');
  const ID = digest(JSON.stringify([organization, request.user.id, request.event, key]));
  const fingerprint = digest(JSON.stringify(ordered(request.data)));
  const previous = await tx.run(SELECT.one.from(commands).where({ ID })) as
    { fingerprint: string; response: string } | undefined;
  if (previous) {
    if (previous.fingerprint !== fingerprint) fail(409, 'This Idempotency-Key was used for different input.');
    return JSON.parse(previous.response);
  }
  try {
    await tx.run(INSERT.into(commands).entries({ ID, fingerprint, response: 'null', createdAt: new Date().toISOString() }));
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === '23505' || code === 'SQLITE_CONSTRAINT_PRIMARYKEY' ||
        code === 'SQLITE_CONSTRAINT_UNIQUE' || code === 'ENTITY_ALREADY_EXISTS') {
      fail(409, 'A matching command is in progress. Retry this request with the same Idempotency-Key.');
    }
    throw error;
  }
  const result = await run();
  await tx.run(UPDATE.entity(commands).set({ response: JSON.stringify(result ?? null) }).where({ ID }));
  return result;
}
