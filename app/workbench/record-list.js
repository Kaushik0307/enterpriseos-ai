import { escape } from './forms.js';

const configuration = {
  requisitions: { search: 'title', date: 'modifiedAt', statuses: ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'ORDERED'] },
  orders: { search: 'title', date: 'modifiedAt', statuses: ['OPEN', 'PART_RECEIVED', 'RECEIVED', 'CLOSED'] },
  invoices: { search: 'reference', date: 'modifiedAt', statuses: ['MATCHED', 'EXCEPTION'] },
  receipts: { search: 'reference', date: 'createdAt', supplier: true },
  suppliers: { search: 'name', date: 'name', fields: ['code', 'name'] },
  activity: { search: 'event', date: 'occurredAt' },
};
const orderLabels = { newest: 'Newest first', oldest: 'Oldest first', name: 'Alphabetical' };
const sizes = [10, 25, 50];

export const defaultList = () => ({ skip: 0, size: 25, search: '', status: '', supplier: '', sort: 'newest' });

export function listQuery(view, criteria) {
  const spec = configuration[view];
  const filters = [];
  const search = (view === 'activity' ? criteria.search.replace(/\s+/g, '_') : criteria.search).toLowerCase();
  if (search) {
    const escaped = search.replaceAll("'", "''");
    filters.push(`(${(spec.fields ?? [spec.search]).map(field => `contains(tolower(${field}),'${escaped}')`).join(' or ')})`);
  }
  if (spec.statuses?.includes(criteria.status)) filters.push(`status eq '${criteria.status}'`);
  if ((spec.statuses || spec.supplier) && /^[a-f\d-]{36}$/i.test(criteria.supplier)) filters.push(`supplier_ID eq ${criteria.supplier}`);
  if (view === 'orders' && /^\d{4}-\d{2}-\d{2}$/.test(criteria.from) && /^\d{4}-\d{2}-\d{2}$/.test(criteria.through)) {
    const end = new Date(Date.parse(criteria.through + 'T00:00:00.000Z') + 86400000).toISOString();
    filters.push(`createdAt ge ${criteria.from}T00:00:00.000Z and createdAt lt ${end}`);
  }
  const order = view === 'suppliers' ? `name ${criteria.sort === 'oldest' ? 'desc' : 'asc'}` : criteria.sort === 'name' ? `${spec.search} asc` :
    `${spec.date} ${criteria.sort === 'oldest' ? 'asc' : 'desc'}`;
  return { $orderby: `${order},ID asc`, $top: criteria.size, $skip: criteria.skip, $count: 'true',
    ...(filters.length ? { $filter: filters.join(' and ') } : {}) };
}

function option(value, label, selected) {
  return `<option value="${escape(value)}"${String(value) === String(selected) ? ' selected' : ''}>${escape(label)}</option>`;
}

export function listControls(view, criteria, suppliers, statusNames) {
  const spec = configuration[view];
  const supplier = spec.statuses || spec.supplier ? `<label>Supplier<select name="supplier">
    ${option('', 'All suppliers', criteria.supplier)}
    ${suppliers.map(item => option(item.ID, item.name, criteria.supplier)).join('')}</select></label>` : '';
  const status = spec.statuses ? `<label>Status<select name="status">
    ${option('', 'All statuses', criteria.status)}
    ${spec.statuses.map(value => option(value, statusNames[value], criteria.status)).join('')}</select></label>` : '';
  const active = [criteria.supplier, criteria.status, criteria.sort !== 'newest', criteria.size !== 25].filter(Boolean).length;
  return `<form class="record-controls ledger-controls" id="record-controls" aria-label="Record filters">
    <label>Search<input type="search" name="search" maxlength="80" value="${escape(criteria.search)}"></label>
    <div class="record-actions"><button class="secondary" type="submit">Apply filters</button>
      ${active || criteria.search || criteria.from ? '<button class="text-button" id="reset-records" type="button">Reset</button>' : ''}</div>
    <details class="record-disclosure"${criteria.filtersOpen ? ' open' : ''}>
      <summary>More filters${active ? ` (${active})` : ''}</summary>
      <div class="record-advanced">${supplier}${status}
        <label>Sort by<select name="sort">${Object.entries(view === 'suppliers'
    ? { newest: 'Name A to Z', oldest: 'Name Z to A' } : orderLabels).map(([key, label]) => option(key, label, criteria.sort)).join('')}</select></label>
        <label>Page size<select name="size">${sizes.map(size => option(size, size, criteria.size)).join('')}</select></label>
      </div>
    </details>
    ${criteria.from && criteria.through ? `<p class="quiet">Report period ${escape(criteria.from)} to ${escape(criteria.through)}</p>` : ''}
  </form>`;
}

export function listCriteria(form) {
  const data = new FormData(form);
  const size = Number(data.get('size'));
  return {
    skip: 0, size: sizes.includes(size) ? size : 25,
    search: String(data.get('search') ?? '').trim().slice(0, 80),
    status: data.get('status') ?? '', supplier: data.get('supplier') ?? '', sort: data.get('sort') ?? 'newest',
    filtersOpen: form.querySelector('details').open,
  };
}
