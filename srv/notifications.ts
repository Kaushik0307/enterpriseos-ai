import cds, { type DatabaseService } from '@sap/cds';

const { SELECT, INSERT, UPDATE } = cds.ql;
export const notificationJobs = 'enterpriseos.NotificationJobs';
export const notifications = 'enterpriseos.Notifications';
const maximumAttempts = 5;
const log = cds.log('notification-worker');

type Job = {
  ID: string; organization: string; recipient: string; resource: string; event: string; attempts: number;
};

export async function deliverNotifications(db: DatabaseService, now = new Date()) {
  const timestamp = now.toISOString();
  const jobs = await db.tx(tx => tx.run(SELECT.from(notificationJobs)
    .where({ status: 'PENDING', availableAt: { '<=': timestamp } }).orderBy('availableAt', 'ID').limit(24))) as Job[];
  let delivered = 0;
  let retried = 0;
  let dead = 0;
  for (const job of jobs) {
    const claim = { ID: job.ID, status: 'PENDING', attempts: job.attempts };
    try {
      const changed = await db.tx(async tx => {
        const updated = await tx.run(UPDATE.entity(notificationJobs)
          .set({ status: 'DELIVERED', completedAt: timestamp }).where(claim));
        if (updated !== 1) return false;
        await tx.run(INSERT.into(notifications).entries({
          ID: job.ID, organization: job.organization, recipient: job.recipient,
          resource: job.resource, event: job.event, createdAt: timestamp,
        }));
        return true;
      });
      delivered += Number(changed);
    } catch {
      const attempts = job.attempts + 1;
      const exhausted = attempts >= maximumAttempts;
      const delay = 30_000 * 2 ** (attempts - 1);
      const changed = await db.tx(tx => tx.run(UPDATE.entity(notificationJobs).set({
        attempts, status: exhausted ? 'DEAD' : 'PENDING',
        availableAt: new Date(now.getTime() + delay).toISOString(),
        completedAt: exhausted ? timestamp : null,
      }).where(claim)));
      if (changed !== 1) continue;
      if (exhausted) dead++;
      else retried++;
      log.warn('Notification delivery failed', { jobId: job.ID, attempts, exhausted });
    }
  }
  return { delivered, retried, dead };
}

export function startNotificationWorker(db: DatabaseService) {
  let stopped = false;
  let timer: NodeJS.Timeout;
  async function poll() {
    try {
      await deliverNotifications(db);
    } catch {
      log.warn('Notification queue unavailable; polling will resume.');
    } finally {
      if (!stopped) timer = setTimeout(() => void poll(), 2_000).unref();
    }
  }
  void poll();
  return () => { stopped = true; clearTimeout(timer); };
}
