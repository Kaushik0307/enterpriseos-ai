import { displayMoney, escape } from './forms.js';

const queues = [
  { label: 'Awaiting approval', entity: 'Requisitions', view: 'requisitions', status: 'SUBMITTED', mark: '▤' },
  { label: 'Open orders', entity: 'PurchaseOrders', view: 'orders', status: 'OPEN', mark: '▱' },
  { label: 'Partial receipts', entity: 'PurchaseOrders', view: 'orders', status: 'PART_RECEIVED', mark: '▧' },
  { label: 'Invoice exceptions', entity: 'Invoices', view: 'invoices', status: 'EXCEPTION', mark: '◧' },
];

const priorities = {
  Approver: ['Review approvals', 'requisitions', 'SUBMITTED'],
  Buyer: ['Review orders', 'orders', 'OPEN'],
  Receiver: ['Review deliveries', 'orders', 'PART_RECEIVED'],
  AccountsPayable: ['Review invoice exceptions', 'invoices', 'EXCEPTION'],
  Auditor: ['View analytics', 'analytics'],
  Requester: ['Open requisitions', 'requisitions'],
};
const date = new Intl.DateTimeFormat('en-IN', { month: 'short', day: 'numeric' });

function endpoint(entity, query) {
  return `${entity}?${new URLSearchParams(query).toString().replaceAll('+', '%20')}`;
}

export async function mountOverview(panel, api, { organization, roles, analytics, navigate }) {
  const priority = Object.keys(priorities).find(role => roles.includes(role));
  const [label, view, status] = (!analytics && priority === 'Auditor' ? null : priorities[priority]) ??
    ['View activity log', 'activity'];
  panel.innerHTML = `<section class="overview-banner">
    <div><p class="eyebrow">${escape(organization)}</p><h1>Purchasing overview</h1>
      <p>Track requests, deliveries and invoices that need attention.</p>
      <button type="button" class="primary" id="priority-view">${escape(label)} <span aria-hidden="true">↗</span></button>
    </div>
    <ol class="overview-stages" aria-label="Procurement lifecycle">
      <li><span>01</span> Request</li><li><span>02</span> Approve</li><li><span>03</span> Receive</li><li><span>04</span> Match</li>
    </ol>
  </section><section class="overview-data" aria-label="Purchasing queues"><p class="quiet">Loading purchasing queues…</p></section>`;
  panel.querySelector('#priority-view').addEventListener('click', () => navigate(view,
    status ? { status } : view === 'requisitions' ? { search: '' } : undefined));
  const output = panel.querySelector('.overview-data');
  try {
    const [counts, invoices, activity] = await Promise.all([
      Promise.all(queues.map(queue =>
        api(endpoint(queue.entity + '/$count', { $filter: `status eq '${queue.status}'` })))),
      api(endpoint('Invoices', { $filter: "status eq 'EXCEPTION'", $orderby: 'modifiedAt desc,ID asc', $top: 4 })),
      api(endpoint('AuditEvents', { $orderby: 'occurredAt desc,ID asc', $top: 5 })),
    ]);
    if (!panel.isConnected) return;
    output.innerHTML = `
      <div class="queue-grid">${queues.map((queue, index) => `
        <button type="button" class="queue-tile" data-queue="${index}"><span class="queue-mark" aria-hidden="true">${queue.mark}</span>
          <strong>${escape(counts[index])}</strong><span class="queue-label">${queue.label}</span><span class="queue-arrow" aria-hidden="true">↗</span>
        </button>`).join('')}</div>
      <div class="overview-columns">
        <section class="panel overview-panel" aria-labelledby="review-heading">
          <header><h2 id="review-heading">Needs invoice review</h2>
            <button class="text-button" type="button" data-queue="3">View exceptions</button></header>
          ${invoices.value.length ? `<ul class="overview-list">${invoices.value.map((invoice, index) => `
            <li><button class="text-button" type="button" data-invoice="${index}">${escape(invoice.reference)}</button>
              <span class="amount">${escape(displayMoney(invoice.declaredTotal, invoice.currency))}</span></li>`).join('')}</ul>`
            : '<p class="overview-empty">No invoice exceptions in this organization.</p>'}
        </section>
        <section class="panel overview-panel" aria-labelledby="activity-heading">
          <header><h2 id="activity-heading">Recent activity</h2>
            <button class="text-button" type="button" data-activity>View log</button></header>
          ${activity.value.length ? `<ul class="overview-list activity-feed">${activity.value.map(event => `
            <li><div><strong>${escape(event.event.toLowerCase().replaceAll('_', ' '))}</strong><small>${escape(event.actor)}</small></div>
              <time datetime="${escape(event.occurredAt)}">${escape(date.format(new Date(event.occurredAt)))}</time></li>`).join('')}</ul>`
            : '<p class="overview-empty">Activity appears here as this organization records purchases.</p>'}
        </section>
      </div>`;
    for (const button of output.querySelectorAll('[data-queue]')) {
      const queue = queues[button.dataset.queue];
      button.addEventListener('click', () => navigate(queue.view, { status: queue.status }));
    }
    for (const button of output.querySelectorAll('[data-invoice]')) {
      const invoice = invoices.value[button.dataset.invoice];
      button.addEventListener('click', () => navigate('invoices', { search: invoice.reference, status: 'EXCEPTION' }));
    }
    output.querySelector('[data-activity]').addEventListener('click', () => navigate('activity'));
  } catch {
    if (!panel.isConnected) return;
    output.innerHTML = '<p role="alert">Purchasing queues could not be loaded.</p><button class="secondary" type="button">Try again</button>';
    output.querySelector('button').addEventListener('click', () => mountOverview(panel, api, { organization, roles, analytics, navigate }));
  }
}
