export const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

const currencies = ['INR', 'USD', 'EUR'];

export function displayMoney(value, currency) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(Number(value));
}

function currencyInput(current = 'INR') {
  return `<label>Currency<select name="currency">${currencies.map(currency =>
    `<option${currency === current ? ' selected' : ''}>${currency}</option>`).join('')}</select></label>`;
}

function draftLine(line = {}) {
  return `<div class="line-row" data-draft-line>
    <label>Item<input name="item" maxlength="120" value="${escape(line.description)}" required></label>
    <label>Quantity<input name="quantity" type="number" min="1" max="100000" value="${escape(line.quantity ?? 1)}" required></label>
    <label>Unit price<input name="price" type="number" min="0" max="99999999999.99" step="0.01" value="${escape(line.unitPrice)}" required></label>
    <button class="small-button" type="button" data-remove-line aria-label="Remove item">×</button>
  </div>`;
}

export function draftForm(suppliers, draft = {}, existingLines = []) {
  return `<form id="action-form">
    <label>Title<input name="title" maxlength="120" value="${escape(draft.title)}" required></label>
    <label>Description<textarea name="description" maxlength="1000">${escape(draft.description)}</textarea></label>
    <div class="form-row">
      <label>Supplier<select name="supplierID" required><option value="">Select supplier</option>
        ${suppliers.map(item => `<option value="${escape(item.ID)}"${item.ID === draft.supplier_ID ? ' selected' : ''}>${escape(item.name)}</option>`).join('')}
      </select></label>
      ${currencyInput(draft.currency)}
    </div>
    <div class="line-list" data-lines>${existingLines.length ? existingLines.map(draftLine).join('') : draftLine()}</div>
    <div><button class="small-button" type="button" data-add-line>Add item</button></div>
    ${submit('Save draft')}
  </form>`;
}

export function bindDraftLines(form) {
  const container = form.querySelector('[data-lines]');
  form.querySelector('[data-add-line]').addEventListener('click', () => {
    if (container.children.length >= 25) return;
    container.insertAdjacentHTML('beforeend', draftLine());
    container.lastElementChild.querySelector('input').focus();
  });
  container.addEventListener('click', event => {
    if (event.target.matches('[data-remove-line]') && container.children.length > 1) {
      event.target.closest('[data-draft-line]').remove();
      container.lastElementChild.querySelector('input').focus();
    }
  });
}

export function draftValues(form) {
  const data = new FormData(form);
  return {
    title: data.get('title'), description: data.get('description'), supplierID: data.get('supplierID'),
    currency: data.get('currency'),
    lines: [...form.querySelectorAll('[data-draft-line]')].map(line => ({
      description: line.querySelector('[name=item]').value,
      quantity: Number(line.querySelector('[name=quantity]').value),
      unitPrice: line.querySelector('[name=price]').value,
    })),
  };
}

export function receiptForm(lines, received) {
  return `<form id="action-form">
    <label>Supplier receipt reference<input name="reference" maxlength="60" required></label>
    <div class="line-list">${lines.map(line => {
      const remaining = line.quantity - (received.get(line.ID) ?? 0);
      return `<div class="line-row receipt" data-order-line="${escape(line.ID)}">
        <div class="line-description"><strong>${escape(line.description)}</strong><span>${remaining} of ${line.quantity} units outstanding</span></div>
        <label>Received units<input name="quantity" type="number" min="0" max="${remaining}" value="0" required ${remaining ? '' : 'disabled'}></label>
      </div>`;
    }).join('')}</div>
    ${submit('Post receipt')}
  </form>`;
}

export function invoiceForm(lines, order, invoice, existingLines = [], available) {
  const existing = new Map(existingLines.map(line => [line.orderLine_ID, line]));
  const suggestedTotal = available && (lines.reduce((sum, line) =>
    sum + Math.round(Number(line.unitPrice) * 100) * (available.get(line.ID) ?? 0), 0) / 100).toFixed(2);
  return `<form id="action-form">
    <div class="form-row">
      <label>Supplier invoice reference<input name="reference" maxlength="60" value="${escape(invoice?.reference)}" required ${invoice ? 'readonly' : ''}></label>
      ${currencyInput(invoice?.currency ?? order.currency)}
    </div>
    <label>Declared invoice total<input name="declaredTotal" type="number" min="0" step="0.01" value="${escape(invoice?.declaredTotal ?? suggestedTotal ?? order.total)}" required></label>
    <div class="line-list">${lines.map(line => `<div class="line-row invoice" data-order-line="${escape(line.ID)}">
      <div class="line-description"><strong>${escape(line.description)}</strong><span>Ordered ${line.quantity} × ${escape(displayMoney(line.unitPrice, order.currency))}</span></div>
      <label>Billed units<input name="quantity" type="number" min="0" max="100000" value="${escape(invoice ? existing.get(line.ID)?.quantity ?? 0 : available?.get(line.ID) ?? line.quantity)}" required></label>
      <label>Billed unit price<input name="price" type="number" min="0" step="0.01" value="${escape(existing.get(line.ID)?.unitPrice ?? line.unitPrice)}" required></label>
    </div>`).join('')}</div>
    ${invoice ? '<label>Correction reason<textarea name="reason" maxlength="500" required></textarea></label>' : ''}
    ${submit(invoice ? 'Reconcile invoice' : 'Register invoice')}
  </form>`;
}

export function lineValues(form, invoice = false) {
  return [...form.querySelectorAll('[data-order-line]')].map(line => {
    const record = { orderLine: line.dataset.orderLine, quantity: Number(line.querySelector('[name=quantity]').value) };
    if (invoice) record.unitPrice = line.querySelector('[name=price]').value;
    return record;
  }).filter(line => line.quantity > 0);
}

export function submit(label, className = 'primary') {
  return `<p class="error-text" role="alert" data-form-error hidden></p>
    <div class="form-actions"><button class="${className}" type="submit">${escape(label)}</button></div>`;
}
