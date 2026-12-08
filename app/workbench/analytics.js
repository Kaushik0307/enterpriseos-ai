import { escape } from './forms.js';

const fiscalMoney = (amount, currency) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(amount);

function csvCell(value) {
  const text = String(value ?? '');
  const safe = /^[\s]*[=+@-]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

function exportSupplierCommitments(rows) {
  const csv = [['Supplier', 'Currency', 'Committed order value'], ...rows.map(row => [row.name, row.currency, row.amount])]
    .map(row => row.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'supplier-commitments.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function dashboard(results, report, openOrders, filters) {
  const rate = report.invoiceCount ? `${(100 * report.matchedInvoices / report.invoiceCount).toFixed(1)}%` : '—';
  const metrics = [
    ['Requisitions', report.requisitions], ['Awaiting approval', report.pendingApprovals],
    ['Approved or ordered', report.approvedRequisitions], ['Rejected', report.rejectedRequisitions],
    ['Purchase orders', report.purchaseOrders], ['Fully received', report.receivedOrders],
    ['Invoice match rate', rate], ['Invoice exceptions', report.invoiceExceptions],
  ];
  const maxima = new Map();
  for (const row of report.monthly) maxima.set(row.currency, Math.max(maxima.get(row.currency) ?? 1, Number(row.amount)));
  results.innerHTML = `
    <section class="stats" aria-label="Reports for the selected period">
      ${metrics.map(([name, number]) => `<div class="stat"><span>${name}</span><strong>${escape(number)}</strong></div>`).join('')}
    </section>
    <div class="analytics-panels">
      <section class="panel analytics-card">
        <h2>Amounts by currency</h2>
        ${report.currencies.length ? `<div class="scroll-table"><table>
        <thead><tr><th>Currency</th><th>Committed</th><th>Matched</th><th>In exception</th></tr></thead><tbody>
        ${report.currencies.map(row => `<tr><th scope="row">${escape(row.currency)}</th>
          <td>${escape(fiscalMoney(row.committedValue, row.currency))}</td><td>${escape(fiscalMoney(row.matchedValue, row.currency))}</td>
          <td>${escape(fiscalMoney(row.exceptionValue, row.currency))}</td></tr>`).join('')}</tbody></table></div>` :
        '<p class="quiet">No order or invoice amounts in this period.</p>'}
      </section>
      <section class="panel analytics-card">
        <h2>Monthly commitments</h2>
        ${report.monthly.length ? `<ul class="commitment-chart">
        ${report.monthly.map(row => `<li><span>${escape(row.month)} · ${escape(row.currency)}</span>
          <meter aria-label="${escape(`${row.month}, ${row.currency} committed order value`)}" min="0"
          max="${maxima.get(row.currency)}" value="${Number(row.amount)}"></meter>
          <strong>${escape(fiscalMoney(row.amount, row.currency))}</strong></li>`).join('')}</ul>` :
        '<p class="quiet">No purchase orders in this period.</p>'}
      </section>
      <section class="panel analytics-card analytics-wide">
        <div class="analytics-title"><h2>Supplier commitments</h2>
        ${report.suppliers.length ? '<button class="secondary" type="button" id="export-supplier-report">Export CSV</button>' : ''}</div>
        ${report.suppliers.length ? `<div class="scroll-table"><table>
          <thead><tr><th>Supplier</th><th>Currency</th><th>Committed order value</th></tr></thead><tbody>
          ${report.suppliers.map(row => `<tr><td><button type="button" class="text-button" data-report-supplier="${escape(row.supplier)}">${escape(row.name)}</button></td>
          <td>${escape(row.currency)}</td><td>${escape(fiscalMoney(row.amount, row.currency))}</td></tr>`).join('')}</tbody></table></div>` :
        '<p class="quiet">No supplier commitments in this period.</p>'}
      </section>
    </div>`;
  results.querySelector('#export-supplier-report')?.addEventListener('click', () => exportSupplierCommitments(report.suppliers));
  results.querySelectorAll('[data-report-supplier]').forEach(button => button.addEventListener('click', () =>
    openOrders({ ...filters, supplier: button.dataset.reportSupplier })));
}

export function mountAnalytics(content, suppliers, loadReport, openOrders) {
  const through = new Date();
  const from = new Date(through);
  from.setUTCDate(from.getUTCDate() - 89);
  content.innerHTML = `<div class="page-heading"><div><h1>Procurement analytics</h1>
    <p>Orders, deliveries and matching performance from recorded transactions.</p></div></div>
    <form class="panel record-controls analytics-filters" aria-label="Analytics filters">
      <label>From date<input type="date" name="from" value="${from.toISOString().slice(0, 10)}" required></label>
      <label>Through date<input type="date" name="through" value="${through.toISOString().slice(0, 10)}" required></label>
      <label>Supplier<select name="supplier"><option value="">All suppliers</option>
        ${suppliers.map(row => `<option value="${escape(row.ID)}">${escape(row.name)}</option>`).join('')}</select></label>
      <div class="record-actions"><button type="submit" class="secondary">Apply date range</button></div>
    </form>
    <div id="analytics-results" aria-live="polite"></div>`;
  const form = content.querySelector('form');
  const results = content.querySelector('#analytics-results');
  const button = form.querySelector('button');
  async function refresh() {
    const filters = Object.fromEntries(new FormData(form));
    results.textContent = 'Loading report…';
    button.disabled = true;
    try {
      const data = await loadReport(filters);
      dashboard(results, data, openOrders, filters);
    } catch (error) {
      results.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  }
  form.addEventListener('submit', event => { event.preventDefault(); void refresh(); });
  void refresh();
}
