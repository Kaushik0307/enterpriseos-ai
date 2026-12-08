const stages = {
  approval: ['Approve a request',
    'An approver reviews a submitted requisition within their currency-specific spending limit. The requester receives the decision in their inbox.',
    'Approval confirmation in the procurement workbench'],
  overview: ['Triage the work',
    'Queues are calculated from the organization’s records. Accounts payable can open a pending invoice exception, while other roles have shortcuts to their own queues.',
    'Purchasing overview with live queues and a pending invoice exception'],
  exception: ['Review a mismatch',
    'An invoice for three units is flagged when only two units have arrived. The team can post the remaining receipt and reconcile the invoice with an audited reason.',
    'Invoice exception showing that billed units exceed received units'],
  analytics: ['Analyse spend',
    'The reporting view filters by date and supplier, keeps totals separated by currency, and allows a reviewer to drill into orders or export the report.',
    'Analytics page showing procurement metrics and supplier commitments'],
};

const buttons = document.querySelectorAll('[data-stage]');
const title = document.querySelector('#scene-title');
const description = document.querySelector('#scene-description');
const image = document.querySelector('#scene-image');
const zoom = document.querySelector('#scene-zoom');
for (const button of buttons) {
  button.addEventListener('click', () => {
    const key = button.dataset.stage;
    const [heading, detail, alt] = stages[key];
    title.textContent = heading;
    description.textContent = detail;
    image.alt = alt;
    image.src = `media/${key}.png`;
    zoom.href = image.src;
    for (const item of buttons) item.setAttribute('aria-pressed', String(item === button));
  });
}
