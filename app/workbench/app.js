import { bindDraftLines, displayMoney, draftForm, draftValues, escape, invoiceForm, lineValues, receiptForm, submit } from './forms.js';
import { defaultList, listControls, listCriteria, listQuery } from './record-list.js';
import { mountAnalytics } from './analytics.js';
import { renderNotifications } from './notifications.js';
import { settleIn } from './motion.js';
import { mountOverview } from './overview.js';

const apiRoot = '/odata/v4/procurement/';
const sections = {
  overview: ['Overview', 'Current purchasing activity and exceptions.'],
  requisitions: ['Requisitions', 'Prepare requests and track purchasing approvals.', 'Requisitions'],
  orders: ['Purchase orders', 'Track issued orders and deliveries.', 'PurchaseOrders'],
  invoices: ['Invoices', 'Review three-way matches and resolve exceptions.', 'Invoices'],
  activity: ['Activity log', 'Review actions recorded for your organization.', 'AuditEvents'],
  analytics: ['Procurement analytics', 'Review current commitments and matching performance.'],
  notifications: ['Notifications', 'Review requisition decisions sent to your workspace account.'],
  policy: ['Policy assistant', 'Search procurement policies for your organization.'],
};
const profiles = {
  requester: 'Requester',
  approver: 'Approver',
  buyer: 'Buyer',
  receiver: 'Receiving',
  ap: 'Accounts payable',
  auditor: 'Auditor',
  harbor: 'Harbor requester',
};
const profileDescriptions = {
  requester: 'Create purchase requests and follow their decisions.',
  approver: 'Review submitted requests against your approval limit.',
  buyer: 'Issue purchase orders and close fully matched orders.',
  receiver: 'Record full and partial deliveries against purchase orders.',
  ap: 'Match invoices to purchase orders and receipts, then resolve exceptions.',
  auditor: 'Review purchasing activity, analytics and the Fiori report.',
  harbor: 'Explore a separate organization with its own records.',
};
const organizations = { ASTER: 'Aster Manufacturing', HARBOR: 'Harbor Supply Co.' };
const statusNames = {
  DRAFT: 'Draft', SUBMITTED: 'Submitted', APPROVED: 'Approved', REJECTED: 'Rejected', ORDERED: 'Ordered',
  OPEN: 'Open', PART_RECEIVED: 'Part received', RECEIVED: 'Received', CLOSED: 'Closed', MATCHED: 'Matched', EXCEPTION: 'Exception',
};
const content = document.querySelector('#content');
const notice = document.querySelector('#notice');
const nav = document.querySelector('#navigation');
const account = document.querySelector('#account');
const workspace = document.querySelector('#workspace');
const dialog = document.querySelector('#editor');
const editorContent = document.querySelector('#editor-content');
const state = {
  localDemo: false, profile: 'requester', auth: null, user: null, view: 'overview',
  rows: [], suppliers: [], revision: 0, lists: new Map(),
};

document.querySelector('#close-editor').addEventListener('click', () => dialog.close());

function message(value, error = false) {
  notice.hidden = !value;
  notice.textContent = value;
  notice.classList.toggle('error', error);
  if (value) void settleIn(notice, { distance: 0, duration: 140 });
}

async function api(path, payload, credential = state.auth) {
  const headers = { Accept: 'application/json' };
  if (credential) headers.Authorization = credential;
  if (payload !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(apiRoot + path, {
    method: payload === undefined ? 'GET' : 'POST',
    headers, body: payload === undefined ? undefined : JSON.stringify(payload), cache: 'no-store',
  });
  const raw = await response.text();
  let body;
  try { body = JSON.parse(raw); } catch { body = raw; }
  if (!response.ok) throw new Error(body?.error?.message ?? `The service returned ${response.status}.`);
  return body;
}

function role(name) {
  return state.user?.roles?.includes(name);
}

function status(value) {
  const label = statusNames[value] ?? value;
  const className = Object.hasOwn(statusNames, value) ? `is-${value.toLowerCase().replaceAll('_', '-')}` : '';
  return `<span class="status-tag ${className}">${escape(label)}</span>`;
}

function date(value) {
  return value ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(value)) : '—';
}

function supplier(id) {
  return state.suppliers.find(item => item.ID === id)?.name ?? '—';
}

function rowButton(row, label) {
  return `<button class="text-button" type="button" data-record="${escape(row.ID)}">${escape(label)}</button>`;
}

const tables = {
  requisitions: [
    ['Requisition', row => rowButton(row, row.title)], ['Supplier', row => escape(supplier(row.supplier_ID))],
    ['Status', row => status(row.status)], ['Amount', row => escape(displayMoney(row.total, row.currency)), 'numeric'],
    ['Updated', row => escape(date(row.modifiedAt)), 'date'],
  ],
  orders: [
    ['Purchase order', row => rowButton(row, row.title)], ['Supplier', row => escape(supplier(row.supplier_ID))],
    ['Status', row => status(row.status)], ['Amount', row => escape(displayMoney(row.total, row.currency)), 'numeric'],
    ['Issued', row => escape(date(row.createdAt)), 'date'],
  ],
  invoices: [
    ['Invoice', row => rowButton(row, row.reference)], ['Supplier', row => escape(supplier(row.supplier_ID))],
    ['Status', row => status(row.status)], ['Declared amount', row => escape(displayMoney(row.declaredTotal, row.currency)), 'numeric'],
    ['Updated', row => escape(date(row.modifiedAt)), 'date'],
  ],
  activity: [
    ['Activity', row => escape(row.event.toLowerCase().replaceAll('_', ' '))],
    ['Account', row => escape(row.actor)], ['Details', row => escape(row.detail || '—')],
    ['Date', row => escape(date(row.occurredAt)), 'date'],
  ],
};

function accountOptions(selected) {
  return Object.entries(profiles).map(([key, label]) =>
    `<option value="${key}"${key === selected ? ' selected' : ''}>${escape(label)}</option>`).join('');
}

async function signIn(profile) {
  const authorization = `Basic ${btoa(`demo.${profile}:workbench-demo`)}`;
  const session = await api('session()', undefined, authorization);
  state.view = state.user ? 'requisitions' : 'overview';
  state.auth = authorization;
  state.user = session;
  state.profile = profile;
  state.rows = [];
  state.suppliers = [];
  state.lists.clear();
  content.replaceChildren();
  message('');
  await refresh();
}

function login() {
  const template = document.querySelector('#login-template');
  content.replaceChildren(template.content.cloneNode(true));
  content.setAttribute('aria-busy', 'false');
  const form = document.querySelector('#start-session');
  form.elements.profile.innerHTML = accountOptions(state.profile);
  const describe = () => {
    form.querySelector('#profile-description').textContent = profileDescriptions[form.elements.profile.value];
  };
  form.elements.profile.addEventListener('change', describe);
  describe();
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    try { await signIn(form.elements.profile.value); }
    catch (error) { message(error.message, true); }
    finally { button.disabled = false; }
  });
}

function renderShell() {
  nav.hidden = false;
  document.querySelector('#sidebar-footer').hidden = !!state.publicPreview;
  workspace.textContent = organizations[state.user.organization] ?? state.user.organization;
  for (const button of nav.querySelectorAll('button')) {
    if (button.dataset.view === 'analytics') {
      button.hidden = !state.procurementAnalytics || !['Approver', 'Buyer', 'AccountsPayable', 'Auditor'].some(role);
    }
    if (button.dataset.view === 'notifications') button.hidden = !state.notificationCenter;
    if (button.dataset.view === 'policy') button.hidden = !!state.publicPreview;
    if (button.dataset.view === state.view) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  account.innerHTML = `<span class="user-role">${escape(state.localDemo ? profiles[state.profile] : state.publicPreview ? 'Auditor' : state.user.username)}</span>
    ${state.publicPreview ? '<span class="preview-label">Read-only demo</span>' : ''}
    ${state.localDemo ? '<button class="secondary" id="switch-account" type="button">Switch account</button>' : ''}`;
  account.querySelector('#switch-account')?.addEventListener('click', openSwitcher);
}

function heading([title, description], action = '') {
  return `<div class="page-heading"><div><h1>${escape(title)}</h1><p>${escape(description)}</p></div>${action}</div>`;
}

function query(entity, parameters = {}) {
  return `${entity}?${new URLSearchParams(parameters).toString().replaceAll('+', '%20')}`;
}

async function refresh() {
  renderShell();
  const current = ++state.revision;
  const view = state.view;
  const definition = sections[view];
  content.setAttribute('aria-busy', 'true');
  if (view === 'overview') {
    const panel = document.createElement('div');
    content.replaceChildren(panel);
    await mountOverview(panel, api, {
      organization: organizations[state.user.organization] ?? state.user.organization,
      roles: state.user.roles,
      analytics: state.procurementAnalytics,
      navigate,
    });
    if (current === state.revision) content.setAttribute('aria-busy', 'false');
    return;
  }
  if (view === 'notifications') {
    content.innerHTML = heading(definition);
    const panel = document.createElement('div');
    content.append(panel);
    renderNotifications(panel, api, async ID => {
      const row = await api(`Requisitions(${ID})`);
      if (current === state.revision) await inspect('requisitions', row);
    });
    content.setAttribute('aria-busy', 'false');
    return;
  }
  if (view === 'analytics') {
    content.innerHTML = heading(definition) + '<p>Loading report filters…</p>';
    try {
      const directory = await api(query('Suppliers', { $orderby: 'name', $top: 100 }));
      if (current !== state.revision) return;
      mountAnalytics(content, directory.value, ({ from, through, supplier }) =>
        api(`analytics(from=${from},through=${through},supplierID=${supplier || 'null'})`), filters => {
        state.lists.set('orders', { ...defaultList(), ...filters });
        state.view = 'orders';
        void refresh();
      });
    } catch (error) {
      if (current === state.revision) message(error.message, true);
    } finally {
      if (current === state.revision) content.setAttribute('aria-busy', 'false');
    }
    return;
  }
  if (view === 'policy') {
    content.innerHTML = heading(definition) + `<section class="panel policy-panel"><form id="policy-form">
      <label>Policy question<textarea name="question" placeholder="How do we handle a duplicate invoice reference?" maxlength="500" required></textarea></label>
      ${submit('Find policy')}
      </form><div id="policy-response" aria-live="polite"></div></section>`;
    content.setAttribute('aria-busy', 'false');
    document.querySelector('#policy-form').addEventListener('submit', policySearch);
    return;
  }

  const [, , entity] = definition;
  const criteria = state.lists.get(view) ?? defaultList();
  try {
    const [result, directory] = await Promise.all([
      api(query(entity, listQuery(view, criteria))),
      api(query('Suppliers', { $orderby: 'name', $top: 100 })),
    ]);
    if (current !== state.revision) return;
    const total = Number(result['@odata.count'] ?? result.value.length);
    if (criteria.skip >= total && criteria.skip > 0) {
      state.lists.set(view, { ...criteria, skip: total ? Math.floor((total - 1) / criteria.size) * criteria.size : 0 });
      return await refresh();
    }
    state.rows = result.value;
    state.suppliers = directory.value;
    renderList(definition, view, total, criteria);
  } catch (error) {
    if (current === state.revision) {
      content.innerHTML = heading(definition) + '<div class="panel empty"><p>Records could not be loaded.</p><button id="retry" class="secondary" type="button">Try again</button></div>';
      message(error.message, true);
      content.querySelector('#retry').addEventListener('click', refresh);
    }
  } finally {
    if (current === state.revision) content.setAttribute('aria-busy', 'false');
  }
}

function renderList(definition, view, total, criteria) {
  const columns = tables[view];
  const create = view === 'requisitions' && role('Requester')
    ? '<button class="primary" id="create-request" type="button">New requisition</button>' : '';
  const rows = state.rows.map(row => `<tr>${columns.map(([, render, className]) =>
    `<td class="${className ?? ''}">${render(row)}</td>`).join('')}</tr>`).join('');
  const resultLabel = total
    ? `Showing ${criteria.skip + 1}–${criteria.skip + state.rows.length} of ${total}`
    : 'No matching records';
  content.innerHTML = heading(definition, create) + `
    <section class="panel" aria-label="${escape(definition[0])}">
      <div class="panel-header"><h2>Records</h2><p class="quiet">${escape(resultLabel)}</p></div>
      ${listControls(view, criteria, state.suppliers, statusNames)}
      ${rows ? `<div class="scroll-table" tabindex="0" aria-label="Scrollable records table"><table>
        <thead><tr>${columns.map(([name, , className]) => `<th scope="col" class="${className ?? ''}">${name}</th>`).join('')}</tr></thead>
        <tbody>${rows}</tbody></table></div>` : '<div class="empty"><h3>No records match</h3><p>Clear filters to see more records.</p></div>'}
      <div class="record-pagination" aria-label="Record pages">
        <button class="secondary" type="button" id="previous-records"${criteria.skip === 0 ? ' disabled' : ''}>Previous page</button>
        <button class="secondary" type="button" id="next-records"${criteria.skip + criteria.size >= total ? ' disabled' : ''}>Next page</button>
      </div>
    </section>`;
  function show(next) {
    state.lists.set(view, next);
    message('');
    refresh();
  }
  content.querySelector('#record-controls').addEventListener('submit', event => {
    event.preventDefault();
    show({ ...listCriteria(event.currentTarget), from: criteria.from, through: criteria.through });
  });
  content.querySelector('#reset-records')?.addEventListener('click', () => show(defaultList()));
  content.querySelector('#previous-records').addEventListener('click', () =>
    show({ ...criteria, skip: Math.max(0, criteria.skip - criteria.size) }));
  content.querySelector('#next-records').addEventListener('click', () =>
    show({ ...criteria, skip: criteria.skip + criteria.size }));
  content.querySelector('#create-request')?.addEventListener('click', createRequisition);
  content.querySelectorAll('[data-record]').forEach(button => button.addEventListener('click', async () => {
    const row = state.rows.find(item => item.ID === button.dataset.record);
    if (!row) return;
    button.disabled = true;
    try { await inspect(view, row); } catch (error) { message(error.message, true); }
    finally { button.disabled = false; }
  }));
}

function open(title, body) {
  document.querySelector('#editor-title').textContent = title;
  editorContent.innerHTML = body;
  dialog.scrollTop = 0;
  if (!dialog.open) dialog.showModal();
  editorContent.querySelector('input:not([readonly]), select, textarea, button')?.focus();
  void settleIn(editorContent, { distance: 5, duration: 170 });
}

function bindAction(handler, confirmation) {
  const form = editorContent.querySelector('#action-form');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button[type=submit]');
    const errorBox = form.querySelector('[data-form-error]');
    errorBox.hidden = true;
    button.disabled = true;
    try {
      const result = await handler(form);
      dialog.close();
      message(typeof confirmation === 'function' ? confirmation(result) : confirmation);
      await refresh();
    } catch (error) {
      errorBox.textContent = error.message;
      errorBox.hidden = false;
    } finally {
      button.disabled = false;
    }
  });
  return form;
}

function createRequisition() {
  open('New requisition', draftForm(state.suppliers.filter(item => item.active)));
  bindDraftLines(bindAction(form => api('createRequisition', draftValues(form)), 'Draft saved.'));
}

function openSwitcher() {
  open('Switch demo account', `<form id="action-form"><label for="switch-profile">Demo account</label>
    <select id="switch-profile" name="profile">${accountOptions(state.profile)}</select>${submit('Switch')}</form>`);
  bindAction(form => signIn(new FormData(form).get('profile')), 'Account switched.');
}

function details(fields) {
  return `<dl class="detail-list">${fields.map(([name, value]) =>
    `<div><dt>${escape(name)}</dt><dd>${escape(value || '—')}</dd></div>`).join('')}</dl>`;
}

function actionButton(action, label, style = 'primary') {
  return `<button class="${style}" data-action="${action}" type="button">${label}</button>`;
}

function actions(handlers) {
  editorContent.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', () => {
    Promise.resolve().then(handlers[button.dataset.action]).catch(error => {
      dialog.close();
      message(error.message, true);
    });
  }));
}

function confirmAction(title, text, verb, request, success, needsReason = false, style = 'primary') {
  open(title, `<form id="action-form"><p>${escape(text)}</p>
    ${needsReason ? '<label>Decision note<textarea name="reason" maxlength="500" required></textarea></label>' : ''}
    ${submit(verb, style)}</form>`);
  bindAction(form => request(new FormData(form).get('reason')), success);
}

function key(row, name) {
  return { [name]: row.ID, expectedVersion: row.version };
}

async function inspect(view, row) {
  if (view === 'requisitions') {
    const requisitionLines = (await api(query('RequisitionLines', { $filter: `requisition_ID eq ${row.ID}`, $orderby: 'position' }))).value;
    const mayDecide = role('Approver') && row.status === 'SUBMITTED' && row.requester !== state.user.username;
    const mayRevise = state.revisionWorkflow && role('Requester') && row.requester === state.user.username &&
      (row.status === 'REJECTED' || row.status === 'DRAFT');
    open(row.title, `<div class="pill-list">${status(row.status)}</div>` +
      details([['Supplier', supplier(row.supplier_ID)], ['Requester', row.requester], ['Amount', displayMoney(row.total, row.currency)], ['Decision', row.decisionReason]]) +
      (row.description ? `<p>${escape(row.description)}</p>` : '') +
      `<ul>${requisitionLines.map(line => `<li>${escape(line.description)} · ${line.quantity} × ${escape(displayMoney(line.unitPrice, row.currency))}</li>`).join('')}</ul>
      <div class="form-actions">
        ${mayRevise ? actionButton('revise', 'Revise requisition', 'secondary') : ''}
        ${role('Requester') && row.status === 'DRAFT' && row.requester === state.user.username ? actionButton('submit', 'Submit requisition') : ''}
        ${mayDecide ? actionButton('reject', 'Reject', 'danger') + actionButton('approve', 'Approve') : ''}
        ${role('Buyer') && row.status === 'APPROVED' ? actionButton('issue', 'Issue purchase order') : ''}
      </div>`);
    actions({
      revise: () => {
        open('Revise requisition', draftForm(state.suppliers.filter(item => item.active), row, requisitionLines));
        bindDraftLines(bindAction(form => api('reviseRequisition', {
          ...key(row, 'requisitionID'), ...draftValues(form),
        }), 'Revision saved as draft.'));
      },
      submit: () => confirmAction('Submit requisition', 'Send this draft to an approver.', 'Submit requisition',
        () => api('submitRequisition', key(row, 'requisitionID')), 'Requisition submitted.'),
      approve: () => confirmAction('Approve requisition', 'Authorize this purchase within your approval limit.', 'Approve requisition',
        () => api('decideRequisition', { ...key(row, 'requisitionID'), approve: true }), 'Requisition approved.'),
      reject: () => confirmAction('Reject requisition', 'Record why the request was declined.', 'Reject requisition',
        reason => api('decideRequisition', { ...key(row, 'requisitionID'), approve: false, reason }), 'Requisition rejected.', true, 'danger'),
      issue: () => confirmAction('Issue purchase order', 'Create the purchase order from the approved requisition.', 'Issue purchase order',
        () => api('issueOrder', key(row, 'requisitionID')), 'Purchase order issued.'),
    });
    return;
  }

  if (view === 'orders') {
    const [orderLines, progress, invoices, allocated] = await Promise.all([
      api(query('PurchaseOrderLines', { $filter: `purchaseOrder_ID eq ${row.ID}`, $orderby: 'position' })),
      api(`receiptProgress(orderID=${row.ID})`),
      api(query('Invoices', { $filter: `purchaseOrder_ID eq ${row.ID}`, $orderby: 'reference asc' })),
      state.partialInvoicing ? api(`invoiceProgress(orderID=${row.ID})`) : { value: [] },
    ]);
    const received = new Map(progress.value.map(line => [line.orderLine, line.received]));
    const matched = new Map(allocated.value.map(line => [line.orderLine, line.matched]));
    const available = state.partialInvoicing
      ? new Map(orderLines.value.map(line => [line.ID,
        Math.max(0, Math.min(line.quantity, received.get(line.ID) ?? 0) - (matched.get(line.ID) ?? 0))]))
      : undefined;
    const referenceList = invoices.value.slice(0, 5).map(invoice => invoice.reference).join(', ');
    open(row.title, `<div class="pill-list">${status(row.status)}</div>` + details([
      ['Supplier', supplier(row.supplier_ID)], ['Amount', displayMoney(row.total, row.currency)],
      ['Invoices', referenceList ? referenceList + (invoices.value.length > 5 ? ' …' : '') : undefined],
    ]) + `<ul>${orderLines.value.map(line => `<li>${escape(line.description)} · ${received.get(line.ID) ?? 0} of ${line.quantity} received${state.partialInvoicing ? ` · ${matched.get(line.ID) ?? 0} invoiced and matched` : ''}</li>`).join('')}</ul>
      <div class="form-actions">
        ${role('Receiver') && ['OPEN', 'PART_RECEIVED'].includes(row.status) ? actionButton('receipt', 'Record receipt') : ''}
        ${role('AccountsPayable') && row.status !== 'CLOSED' && (state.partialInvoicing || !invoices.value.length) ? actionButton('invoice', 'Register invoice') : ''}
        ${state.partialInvoicing && role('Buyer') && row.status === 'RECEIVED' ? actionButton('close', 'Close order') : ''}
      </div>`);
    actions({
      receipt: () => {
        open('Record goods receipt', receiptForm(orderLines.value, received));
        bindAction(form => api('postReceipt', {
          ...key(row, 'orderID'), reference: new FormData(form).get('reference'), lines: lineValues(form),
        }), 'Goods receipt posted.');
      },
      invoice: () => {
        open('Register supplier invoice', invoiceForm(orderLines.value, row, undefined, [], available));
        bindAction(form => invoiceAction('registerInvoice', form, key(row, 'orderID')),
          result => result.status === 'MATCHED' ? 'Invoice matched.' : 'Invoice registered with exceptions.');
      },
      close: () => confirmAction('Close purchase order', 'Close an order after all ordered quantities are received and matched.',
        'Close order', () => api('closeOrder', key(row, 'orderID')), 'Purchase order closed.'),
    });
    return;
  }

  open(`Invoice ${row.reference}`, `<div class="pill-list">${status(row.status)}</div>` + details([
    ['Supplier', supplier(row.supplier_ID)], ['Declared total', displayMoney(row.declaredTotal, row.currency)], ['Reference', row.reference],
  ]) + `<ul>${JSON.parse(row.exceptions || '[]').map(issue => `<li>${escape(issue)}</li>`).join('')}</ul>
    <div class="form-actions">${row.status === 'EXCEPTION' && role('AccountsPayable') ? actionButton('reconcile', 'Review exception') : ''}</div>`);
  actions({
    reconcile: async () => {
      const [order, ordered, billed] = await Promise.all([
        api(`PurchaseOrders(${row.purchaseOrder_ID})`),
        api(query('PurchaseOrderLines', { $filter: `purchaseOrder_ID eq ${row.purchaseOrder_ID}`, $orderby: 'position' })),
        api(query('InvoiceLines', { $filter: `invoice_ID eq ${row.ID}` })),
      ]);
      open('Reconcile invoice', invoiceForm(ordered.value, order, row, billed.value));
      bindAction(form => invoiceAction('reconcileInvoice', form, key(row, 'invoiceID')),
        result => result.status === 'MATCHED' ? 'Invoice reconciled.' : 'Review saved. Exceptions remain.');
    },
  });
}

function invoiceAction(name, form, keys) {
  const values = new FormData(form);
  return api(name, {
    ...keys, currency: values.get('currency'), declaredTotal: values.get('declaredTotal'),
    lines: lineValues(form, true),
    ...(name === 'reconcileInvoice' ? { reason: values.get('reason') } : { reference: values.get('reference') }),
  });
}

async function policySearch(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  const output = document.querySelector('#policy-response');
  button.disabled = true;
  try {
    const response = await api('askPolicy', { question: new FormData(form).get('question') });
    output.innerHTML = `<div class="policy-response"><h2>Policy answer</h2><p>${escape(response.answer)}</p>
      ${response.sources.map(source => `<article class="policy-source"><strong>${escape(source.id)} · ${escape(source.title)}</strong>
        <p>${escape(source.excerpt)}</p></article>`).join('')}</div>`;
  } catch (error) {
    output.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function navigate(view, filters) {
  if (!view || (view === state.view && !filters)) return;
  if (filters) state.lists.set(view, { ...defaultList(), ...filters });
  state.view = view;
  message('');
  await refresh();
  if (state.view === view) void settleIn(content.querySelector('h1'));
}

nav.addEventListener('click', event => void navigate(event.target.closest('[data-view]')?.dataset.view));

async function initialize() {
  try {
    const response = await fetch('/workbench/config', { cache: 'no-store' });
    if (!response.ok) throw new Error('Workspace configuration is unavailable.');
    const configuration = await response.json();
    state.localDemo = configuration.localDemo;
    state.publicPreview = configuration.publicPreview === true;
    state.revisionWorkflow = configuration.revisionWorkflow === true;
    state.partialInvoicing = configuration.partialInvoicing === true;
    state.procurementAnalytics = configuration.procurementAnalytics === true;
    state.notificationCenter = configuration.notificationCenter === true;
    if (state.localDemo) login();
    else {
      state.user = await api('session()');
      await refresh();
    }
  } catch (error) {
    content.setAttribute('aria-busy', 'false');
    content.innerHTML = '<section class="welcome"><h1>Workspace unavailable</h1><p>Open the procurement workspace through the configured organization gateway.</p></section>';
    message(error.message, true);
  }
}

initialize();
