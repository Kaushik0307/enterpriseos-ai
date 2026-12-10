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
  receipts: ['Goods receipts', 'Browse posted deliveries and quantities.', 'GoodsReceipts'],
  invoices: ['Invoices', 'Review three-way matches and resolve exceptions.', 'Invoices'],
  suppliers: ['Suppliers', 'Browse the supplier master and reference codes.', 'Suppliers'],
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
  receipts: [
    ['Receipt', row => rowButton(row, row.reference)], ['Supplier', row => escape(supplier(row.supplier_ID))],
    ['Posted', row => escape(date(row.createdAt)), 'date'],
  ],
  suppliers: [
    ['Supplier', row => rowButton(row, row.name)], ['Code', row => escape(row.code)],
    ['Status', row => escape(row.active ? 'Active' : 'Inactive')],
  ],
  activity: [
    ['Activity', row => escape(row.event.toLowerCase().replaceAll('_', ' '))],
    ['Account', row => escape(row.actor)], ['Details', row => escape(row.detail || '—')],
    ['Date', row => escape(date(row.occurredAt)), 'date'],
  ],
};
const objectViews = {
  requisitions: 'Requisition', orders: 'Purchase order', receipts: 'Goods receipt',
  invoices: 'Supplier invoice', suppliers: 'Supplier',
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

async function credentialRequest(action, payload) {
  const result = await fetch('/workbench/auth/' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), cache: 'no-store',
  });
  if (!result.ok) throw new Error((await result.json()).error.message);
  if (result.status === 201) return result.json();
}

function credentialLogin() {
  nav.hidden = true;
  document.querySelector('#sidebar-footer').hidden = true;
  account.replaceChildren();
  workspace.textContent = 'Procurement workspace';
  if (state.emailCodeAccess && !state.githubAccess && !state.googleAccess) {
    emailCodeLogin();
    return;
  }
  if (state.managedAccounts || state.githubAccess || state.googleAccess) {
    providerLogin();
    return;
  }
  content.replaceChildren(document.querySelector('#credentials-template').content.cloneNode(true));
  content.setAttribute('aria-busy', 'false');
  const form = content.querySelector('form');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      await credentialRequest('login', Object.fromEntries(new FormData(form)));
      form.reset();
      state.user = await api('session()');
      syncObjectFromLocation();
      message('');
      await refresh();
    } catch (error) {
      message(error.message, true);
    } finally {
      button.disabled = false;
    }
  });
}

function providerLogin() {
  content.replaceChildren(document.querySelector('#provider-template').content.cloneNode(true));
  content.setAttribute('aria-busy', 'false');
  const url = new URL(location.href);
  const signin = url.searchParams.get('signin');
  if (signin) {
    url.searchParams.delete('signin');
    history.replaceState(null, '', url);
    message(signin === 'invite' ? 'This invitation is unavailable for your verified email.' : 'Sign-in could not be completed. Try again with an account that has a verified email.', true);
  }
  const form = content.querySelector('#provider-login');
  const google = form.querySelector('[value="google"]');
  const github = form.querySelector('[value="github"]');
  const email = form.querySelector('#use-email');
  google.hidden = !state.googleAccess;
  github.hidden = !state.githubAccess;
  email.hidden = !state.emailCodeAccess;
  form.hidden = !state.googleAccess && !state.githubAccess && !state.emailCodeAccess;
  content.querySelector('#provider-unavailable').hidden = !form.hidden;
  email.addEventListener('click', () => {
    message('');
    emailCodeLogin(form.elements.invite.value);
    content.querySelector('#request-code [name="email"]').focus();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const method = event.submitter?.value;
    if (!['github', 'google'].includes(method)) return;
    for (const button of form.querySelectorAll('button')) button.disabled = true;
    try {
      const { authorize } = await credentialRequest(method, { invite: form.elements.invite.value.trim() });
      location.assign(authorize);
    } catch (error) {
      message(error.message, true);
      for (const button of form.querySelectorAll('button')) button.disabled = false;
    }
  });
}

function emailCodeLogin(invite = '') {
  content.replaceChildren(document.querySelector('#email-code-template').content.cloneNode(true));
  content.setAttribute('aria-busy', 'false');
  const request = content.querySelector('#request-code');
  const verify = content.querySelector('#verify-code');
  verify.elements.invite.value = invite;
  if (invite) verify.querySelector('details').open = true;
  const otherMethods = content.querySelector('#other-signin');
  otherMethods.hidden = !state.githubAccess && !state.googleAccess;
  otherMethods.addEventListener('click', () => {
    message('');
    providerLogin();
    content.querySelector('#use-email').focus();
  });
  let email;
  request.addEventListener('submit', async event => {
    event.preventDefault();
    const button = request.querySelector('button');
    button.disabled = true;
    try {
      email = request.elements.email.value;
      await credentialRequest('request-code', { email });
      message('Check your email for the sign-in code.');
      request.hidden = true;
      verify.hidden = false;
      verify.elements.code.focus();
    } catch (error) { message(error.message, true); }
    finally { button.disabled = false; }
  });
  verify.addEventListener('submit', async event => {
    event.preventDefault();
    const button = verify.querySelector('button');
    button.disabled = true;
    try {
      await credentialRequest('verify-code', { email, ...Object.fromEntries(new FormData(verify)) });
      verify.reset();
      state.user = await api('session()');
      syncObjectFromLocation();
      message('');
      await refresh();
    } catch (error) { message(error.message, true); }
    finally { button.disabled = false; }
  });
  verify.querySelector('#change-email').addEventListener('click', () => {
    verify.reset();
    verify.hidden = true;
    request.hidden = false;
    request.elements.email.focus();
    message('');
  });
}

async function openWorkspaces() {
  try {
    const result = await fetch('/workbench/auth/workspaces', { cache: 'no-store' });
    const body = await result.json();
    if (!result.ok) throw new Error(body.error.message);
    const owner = body.workspaces.find(workspace => workspace.code === body.current)?.owner;
    const sample = body.workspaces.find(item => item.owner && item.code.startsWith('SAMPLE_'));
    open('Workspaces', `<form id="action-form"><label>Workspace<select name="organization">${body.workspaces.map(item =>
      `<option value="${escape(item.code)}"${item.code === body.current ? ' selected' : ''}>${escape(item.name)} · ${item.owner ? 'Owner' : 'Approver'}</option>`).join('')}</select></label>
      ${submit('Open workspace')}</form>
      ${owner && !sample ? '<p>Explore a separate workspace with sample purchasing records.</p><button class="secondary" id="load-sample" type="button">Load sample data</button><p id="sample-error" class="error-text" role="alert" hidden></p>' : ''}
      ${owner ? '<form id="invite-form"><label>Approver’s email<input type="email" required maxlength="254" name="email"></label><button type="submit" class="secondary">Create approver invitation</button></form><output id="invitation-output" aria-live="polite"></output>' : ''}`);
    async function showWorkspace() {
      state.user = await api('session()');
      history.replaceState(null, '', location.pathname);
      Object.assign(state, { view: 'overview', object: null, rows: [], suppliers: [] });
      state.lists.clear();
    }
    bindAction(async form => {
      await credentialRequest('workspace', Object.fromEntries(new FormData(form)));
      await showWorkspace();
    }, 'Workspace switched.');
    editorContent.querySelector('#load-sample')?.addEventListener('click', async event => {
      const button = event.currentTarget;
      const errorBox = editorContent.querySelector('#sample-error');
      errorBox.hidden = true;
      button.disabled = true;
      try {
        await credentialRequest('sample-workspace', {});
        await showWorkspace();
        dialog.close();
        message('Sample procurement workspace opened.');
        await refresh();
      } catch (error) {
        errorBox.textContent = error.message;
        errorBox.hidden = false;
      } finally {
        button.disabled = false;
      }
    });
    editorContent.querySelector('#invite-form')?.addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const button = form.querySelector('button');
      const output = editorContent.querySelector('#invitation-output');
      button.disabled = true;
      try {
        const { invitation } = await credentialRequest('invite-approver', Object.fromEntries(new FormData(form)));
        output.innerHTML = '<label>One-time invitation code<input readonly aria-label="One-time invitation code"></label>';
        output.querySelector('input').value = invitation;
        output.querySelector('input').select();
      } catch (error) { output.textContent = error.message; }
      finally { button.disabled = false; }
    });
  } catch (error) { message(error.message, true); }
}

async function signOut() {
  try {
    await credentialRequest('logout', {});
    state.revision++;
    Object.assign(state, { user: null, view: 'overview', object: null, rows: [], suppliers: [] });
    state.lists.clear();
    history.replaceState(null, '', location.pathname);
    message('');
    credentialLogin();
  } catch (error) {
    message(error.message, true);
  }
}

function organizationName() {
  return state.user.organizationName || organizations[state.user.organization] || state.user.organization;
}

function viewAvailable(view) {
  if (view === 'analytics') return state.procurementAnalytics && ['Approver', 'Buyer', 'AccountsPayable', 'Auditor'].some(role);
  if (view === 'activity') return ['Buyer', 'Auditor'].some(role);
  if (view === 'notifications') return state.notificationCenter;
  if (view === 'policy') return !state.publicPreview || !!state.practiceRole;
  return Object.hasOwn(sections, view);
}

async function openPractice(button) {
  button.disabled = true;
  try {
    if (!state.practiceRole) {
      await credentialRequest('practice', {});
      state.practiceRole = 'operator';
      state.notificationCenter = true;
    } else {
      const role = state.practiceRole === 'operator' ? 'approver' : 'operator';
      await credentialRequest('practice-role', { role });
      state.practiceRole = role;
    }
    state.user = await api('session()');
    history.replaceState(null, '', location.pathname);
    Object.assign(state, { view: 'overview', object: null, rows: [], suppliers: [] });
    state.lists.clear();
    message('');
    await refresh();
  } catch (error) {
    message(error.message, true);
  } finally {
    button.disabled = false;
  }
}

function renderShell() {
  nav.hidden = false;
  const footer = document.querySelector('#sidebar-footer');
  footer.hidden = state.publicPreview && !state.practiceEnabled;
  footer.querySelector('[data-fiori]').hidden = !!state.publicPreview;
  footer.querySelector('[data-demo-guide]').hidden = !state.practiceEnabled;
  workspace.textContent = organizationName();
  for (const button of nav.querySelectorAll('button')) {
    button.hidden = !viewAvailable(button.dataset.view);
    if (button.dataset.view === state.view) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  const actor = state.practiceRole === 'approver' ? 'Approver' : 'Operator';
  const accountName = state.localDemo ? profiles[state.profile] :
    state.publicPreview ? (state.practiceRole ? actor : 'Auditor') : (state.user.displayName || state.user.username);
  const practiceAction = !state.practiceRole ? 'Start testing' : state.practiceRole === 'approver' ? 'Switch to Operator' : 'Switch to Approver';
  account.innerHTML = `<span class="user-role">${escape(accountName)}</span>
    ${state.publicPreview ? `<span class="preview-label">${state.practiceRole ? 'Practice mode' : 'Read-only demo'}</span>` : ''}
    ${state.practiceEnabled ? `<button class="secondary" id="practice" type="button">${practiceAction}</button>` : ''}
    ${state.localDemo ? '<button class="secondary" id="switch-account" type="button">Switch account</button>' : ''}
    ${state.managedAccounts || state.emailCodeAccess ? '<button class="secondary" id="workspaces" type="button">Workspaces</button>' : ''}
    ${state.signInRequired ? '<button class="secondary" id="sign-out" type="button">Sign out</button>' : ''}`;
  account.querySelector('#switch-account')?.addEventListener('click', openSwitcher);
  account.querySelector('#sign-out')?.addEventListener('click', signOut);
  account.querySelector('#workspaces')?.addEventListener('click', () => void openWorkspaces());
  account.querySelector('#practice')?.addEventListener('click', event => void openPractice(event.currentTarget));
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
  if (state.object) {
    await loadObject(view, state.object, current);
    return;
  }
  if (view === 'overview') {
    const panel = document.createElement('div');
    content.replaceChildren(panel);
    await mountOverview(panel, api, {
      organization: organizationName(),
      roles: state.user.roles,
      analytics: state.procurementAnalytics,
      navigate,
      openObject,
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
      if (current !== state.revision) return;
      if (state.signInRequired || state.practiceRole) await openObject('requisitions', ID);
      else await inspect('requisitions', row);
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
  const canCreate = (view === 'requisitions' && role('Requester')) || (view === 'suppliers' && role('Buyer'));
  const create = canCreate ? `<button class="primary" id="create-record" type="button">${view === 'suppliers' ? 'New supplier' : 'New requisition'}</button>` : '';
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
  content.querySelector('#create-record')?.addEventListener('click', view === 'suppliers' ? createSupplier : createRequisition);
  content.querySelectorAll('[data-record]').forEach(button => button.addEventListener('click', async () => {
    const row = state.rows.find(item => item.ID === button.dataset.record);
    if (!row) return;
    if (state.signInRequired || state.publicPreview || ['receipts', 'suppliers'].includes(view)) return openObject(view, row.ID);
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

function createSupplier() {
  open('New supplier', `<form id="action-form"><label>Supplier code<input name="code" maxlength="30" required></label>
    <label>Supplier name<input name="name" maxlength="100" required></label>${submit('Save supplier')}</form>`);
  bindAction(form => api('createSupplier', Object.fromEntries(new FormData(form))), 'Supplier saved.');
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

function actions(handlers, root = editorContent) {
  root.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', () => {
    Promise.resolve().then(handlers[button.dataset.action]).catch(error => {
      dialog.close();
      message(error.message, true);
    });
  }));
}

function syncObjectFromLocation() {
  const [view, ID] = location.hash.slice(1).split('/');
  if (Object.hasOwn(objectViews, view) && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(ID ?? '') && viewAvailable(view)) {
    state.view = view;
    state.object = ID;
  } else state.object = null;
}

async function openObject(view, ID) {
  if (!Object.hasOwn(objectViews, view) || !viewAvailable(view)) return;
  history.pushState(null, '', `#${view}/${ID}`);
  closeObjectDialog();
  syncObjectFromLocation();
  await refresh();
}

function closeObjectDialog() {
  if (dialog.open) dialog.close();
}

async function loadObject(view, id, revision) {
  content.innerHTML = '<p class="quiet">Loading record…</p>';
  try {
    const [record, directory] = await Promise.all([
      api(`${sections[view][2]}(${id})`),
      api(query('Suppliers', { $orderby: 'name', $top: 100 })),
    ]);
    if (revision !== state.revision) return;
    state.suppliers = directory.value;
    await inspect(view, record, true);
  } catch {
    if (revision !== state.revision) return;
    content.innerHTML = `<div class="panel empty"><h1>Record unavailable</h1><p>The record is outside this workspace or could not be loaded.</p>
      <button class="secondary" id="object-back" type="button">Back to list</button></div>`;
    content.querySelector('#object-back').addEventListener('click', () => navigate(view));
  } finally {
    if (revision === state.revision) content.setAttribute('aria-busy', 'false');
  }
}

function objectPanel(view, row, title, body) {
  content.innerHTML = `<article class="object-page">
    <button class="text-button" id="object-back" type="button">← ${escape(sections[view][0])}</button>
    <header><p class="eyebrow">${objectViews[view]}</p><h1 tabindex="-1">${escape(title)}</h1>
      <p class="quiet object-key">Record ID ${escape(row.ID)}</p></header>
    <section class="panel object-body" aria-label="Record details">${body}</section>
    </article>`;
  content.querySelector('#object-back').addEventListener('click', () => navigate(view));
  const label = content.querySelector('h1');
  label.focus();
  void settleIn(label);
  return content;
}

function lineTable(caption, headers, rows) {
  if (!rows.length) return '';
  return `<div class="scroll-table" tabindex="0" aria-label="${escape(caption)}"><table class="object-lines">
    <caption>${escape(caption)}</caption><thead><tr>${headers.map(header => `<th scope="col">${escape(header)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map(value => `<td>${escape(value)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>`;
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

async function inspect(view, row, dedicated = false) {
  const revision = state.revision;
  const show = (title, body) => {
    if (revision !== state.revision) return document.createElement('div');
    if (dedicated) return objectPanel(view, row, title, body);
    open(title, body);
    return editorContent;
  };
  if (view === 'suppliers') {
    show(row.name, details([['Supplier code', row.code], ['Organization', organizationName()], ['Status', row.active ? 'Active' : 'Inactive']]));
    return;
  }
  if (view === 'receipts') {
    const [lines, orders] = await Promise.all([
      api(query('GoodsReceiptLines', { $filter: `receipt_ID eq ${row.ID}` })),
      api(query('PurchaseOrderLines', { $filter: `purchaseOrder_ID eq ${row.purchaseOrder_ID}` })),
    ]);
    const materials = new Map(orders.value.map(line => [line.ID, line.description]));
    const root = show(row.reference, details([['Supplier', supplier(row.supplier_ID)], ['Posted', date(row.createdAt)]]) +
      lineTable('Received items', ['Item', 'Quantity'], lines.value.map(line => [materials.get(line.orderLine_ID), line.quantity])) +
      '<button class="secondary" id="linked-order" type="button">View purchase order</button>');
    root.querySelector('#linked-order')?.addEventListener('click', () => openObject('orders', row.purchaseOrder_ID));
    return;
  }
  if (view === 'requisitions') {
    const [items, related] = await Promise.all([
      api(query('RequisitionLines', { $filter: `requisition_ID eq ${row.ID}`, $orderby: 'position' })),
      dedicated && row.status === 'ORDERED' ? api(query('PurchaseOrders', { $filter: `requisition_ID eq ${row.ID}`, $top: 1 })) : null,
    ]);
    const requisitionLines = items.value;
    const linkedOrder = related?.value[0];
    const mayDecide = role('Approver') && row.status === 'SUBMITTED' && row.requester !== state.user.username;
    const mayRevise = state.revisionWorkflow && role('Requester') && row.requester === state.user.username &&
      (row.status === 'REJECTED' || row.status === 'DRAFT');
    const root = show(row.title, `<div class="pill-list">${status(row.status)}</div>` +
      details([['Supplier', supplier(row.supplier_ID)], ['Requester', row.requester], ['Amount', displayMoney(row.total, row.currency)], ['Decision', row.decisionReason]]) +
      (row.description ? `<p>${escape(row.description)}</p>` : '') +
      lineTable('Requisition items', ['Position', 'Item', 'Quantity', 'Unit price'], requisitionLines.map(line =>
        [line.position, line.description, line.quantity, displayMoney(line.unitPrice, row.currency)])) + `
      <div class="form-actions">
        ${linkedOrder ? actionButton('viewOrder', 'View purchase order', 'secondary') : ''}
        ${mayRevise ? actionButton('revise', 'Revise requisition', 'secondary') : ''}
        ${role('Requester') && row.status === 'DRAFT' && row.requester === state.user.username ? actionButton('submit', 'Submit requisition') : ''}
        ${mayDecide ? actionButton('reject', 'Reject', 'danger') + actionButton('approve', 'Approve') : ''}
        ${role('Buyer') && row.status === 'APPROVED' ? actionButton('issue', 'Issue purchase order') : ''}
      </div>`);
    actions({
      viewOrder: () => openObject('orders', linkedOrder.ID),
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
    }, root);
    return;
  }

  if (view === 'orders') {
    const [orderLines, progress, invoices, allocated, receipts] = await Promise.all([
      api(query('PurchaseOrderLines', { $filter: `purchaseOrder_ID eq ${row.ID}`, $orderby: 'position' })),
      api(`receiptProgress(orderID=${row.ID})`),
      api(query('Invoices', { $filter: `purchaseOrder_ID eq ${row.ID}`, $orderby: 'reference asc' })),
      state.partialInvoicing ? api(`invoiceProgress(orderID=${row.ID})`) : { value: [] },
      dedicated ? api(query('GoodsReceipts', { $filter: `purchaseOrder_ID eq ${row.ID}`, $orderby: 'createdAt desc', $top: 10 }))
        : { value: [] },
    ]);
    const received = new Map(progress.value.map(line => [line.orderLine, line.received]));
    const matched = new Map(allocated.value.map(line => [line.orderLine, line.matched]));
    const available = state.partialInvoicing
      ? new Map(orderLines.value.map(line => [line.ID,
        Math.max(0, Math.min(line.quantity, received.get(line.ID) ?? 0) - (matched.get(line.ID) ?? 0))]))
      : undefined;
    const referenceList = invoices.value.slice(0, 5).map(invoice => invoice.reference).join(', ');
    const root = show(row.title, `<div class="pill-list">${status(row.status)}</div>` + details([
      ['Supplier', supplier(row.supplier_ID)], ['Amount', displayMoney(row.total, row.currency)],
      ['Invoices', referenceList ? referenceList + (invoices.value.length > 5 ? ' …' : '') : undefined],
    ]) + (dedicated ? lineTable('Purchase order items', ['Item', 'Ordered', 'Received', 'Matched'], orderLines.value.map(line =>
      [line.description, line.quantity, received.get(line.ID) ?? 0, matched.get(line.ID) ?? 0])) :
      `<ul>${orderLines.value.map(line => `<li>${escape(line.description)} · ${received.get(line.ID) ?? 0} of ${line.quantity} received${state.partialInvoicing ? ` · ${matched.get(line.ID) ?? 0} invoiced and matched` : ''}</li>`).join('')}</ul>`) +
      (dedicated ? `<div class="related-records">
        ${receipts.value.map(record => `<button class="secondary" data-receipt="${escape(record.ID)}" type="button">${escape(record.reference)}</button>`).join('')}
        ${invoices.value.slice(0, 10).map(record => `<button class="secondary" data-invoice="${escape(record.ID)}" type="button">${escape(record.reference)}</button>`).join('')}
      </div>` : '') + `
      <div class="form-actions">
        ${role('Receiver') && ['OPEN', 'PART_RECEIVED'].includes(row.status) ? actionButton('receipt', 'Record receipt') : ''}
        ${role('AccountsPayable') && row.status !== 'CLOSED' && (state.partialInvoicing || !invoices.value.length) ? actionButton('invoice', 'Register invoice') : ''}
        ${state.partialInvoicing && role('Buyer') && row.status === 'RECEIVED' ? actionButton('close', 'Close order') : ''}
      </div>`);
    root.querySelectorAll('[data-receipt]').forEach(button => button.addEventListener('click', () => openObject('receipts', button.dataset.receipt)));
    root.querySelectorAll('[data-invoice]').forEach(button => button.addEventListener('click', () => openObject('invoices', button.dataset.invoice)));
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
    }, root);
    return;
  }

  const [billedItems, invoiceOrderItems] = dedicated ? await Promise.all([
    api(query('InvoiceLines', { $filter: `invoice_ID eq ${row.ID}` })),
    api(query('PurchaseOrderLines', { $filter: `purchaseOrder_ID eq ${row.purchaseOrder_ID}` })),
  ]) : [{ value: [] }, { value: [] }];
  const descriptions = new Map(invoiceOrderItems.value.map(line => [line.ID, line.description]));
  const root = show(`Invoice ${row.reference}`, `<div class="pill-list">${status(row.status)}</div>` + details([
    ['Supplier', supplier(row.supplier_ID)], ['Declared total', displayMoney(row.declaredTotal, row.currency)], ['Reference', row.reference],
  ]) + lineTable('Invoice items', ['Item', 'Quantity', 'Unit price'], billedItems.value.map(line =>
    [descriptions.get(line.orderLine_ID) ?? '—', line.quantity, displayMoney(line.unitPrice, row.currency)])) +
    `<ul>${JSON.parse(row.exceptions || '[]').map(issue => `<li>${escape(issue)}</li>`).join('')}</ul>
    <div class="form-actions">${dedicated ? actionButton('order', 'View purchase order', 'secondary') : ''}
    ${row.status === 'EXCEPTION' && role('AccountsPayable') ? actionButton('reconcile', 'Review exception') : ''}</div>`);
  actions({
    order: () => openObject('orders', row.purchaseOrder_ID),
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
  }, root);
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
  if (!viewAvailable(view) || (view === state.view && !filters && !state.object)) return;
  if (filters) state.lists.set(view, { ...defaultList(), ...filters });
  if (state.object) history.replaceState(null, '', location.pathname);
  state.object = null;
  state.view = view;
  message('');
  await refresh();
  if (state.view === view) void settleIn(content.querySelector('h1'));
}

nav.addEventListener('click', event => void navigate(event.target.closest('[data-view]')?.dataset.view));
window.addEventListener('hashchange', () => {
  if (!state.user) return;
  syncObjectFromLocation();
  void refresh();
});

async function initialize() {
  try {
    const response = await fetch('/workbench/config', { cache: 'no-store' });
    if (!response.ok) throw new Error('Workspace configuration is unavailable.');
    const configuration = await response.json();
    state.localDemo = configuration.localDemo;
    state.publicPreview = configuration.publicPreview === true;
    state.practiceEnabled = configuration.practiceEnabled === true;
    state.practiceRole = configuration.practiceRole;
    state.signInRequired = configuration.signInRequired === true;
    state.managedAccounts = configuration.managedAccounts === true;
    state.emailCodeAccess = configuration.emailCodeAccess === true;
    state.githubAccess = configuration.githubAccess === true;
    state.googleAccess = configuration.googleAccess === true;
    document.body.classList.toggle('workspace-mode', state.signInRequired);
    state.revisionWorkflow = configuration.revisionWorkflow === true;
    state.partialInvoicing = configuration.partialInvoicing === true;
    state.procurementAnalytics = configuration.procurementAnalytics === true;
    state.notificationCenter = configuration.notificationCenter === true;
    if (state.localDemo) login();
    else if (state.signInRequired) {
      try {
        state.user = await api('session()');
        syncObjectFromLocation();
        await refresh();
      } catch {
        credentialLogin();
      }
    }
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
