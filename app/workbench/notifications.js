import { escape } from './forms.js';
import { settleIn } from './motion.js';

const pageSize = 20;
const eventLabels = { REQUISITION_APPROVED: 'Requisition approved', REQUISITION_REJECTED: 'Requisition rejected' };
const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

export function renderNotifications(panel, api, openRequisition) {
  let page = 0;
  let notifications = [];
  let busy = false;
  let errorMessage = '';

  function render(hasOlder) {
    if (!panel.isConnected) return;
    panel.innerHTML = `<div class="panel scroll-table">
      <table><thead><tr><th>Decision</th><th>Received</th><th>Status</th><th>Action</th></tr></thead>
      <tbody>${notifications.map((row, index) => `<tr>
        <td><button class="text-button" type="button" data-open="${index}" data-notification="${escape(row.ID)}">${escape(eventLabels[row.event] ?? 'Requisition decision')}</button></td>
        <td>${escape(dateTime.format(new Date(row.createdAt)))}</td>
        <td>${row.readAt ? 'Read' : 'Unread'}</td>
        <td>${row.readAt ? '—' : `<button class="secondary" type="button" data-read="${index}" aria-label="Mark as read">Mark as read</button>`}</td>
      </tr>`).join('') || '<tr><td colspan="4" class="empty">No notifications on this page.</td></tr>'}</tbody></table></div>
      <div class="notification-controls">
        <button type="button" class="secondary" data-page="-1"${page === 0 ? ' disabled' : ''}>Newer</button>
        <button type="button" class="secondary" data-page="1"${hasOlder ? '' : ' disabled'}>Older</button>
        <button type="button" class="secondary" data-refresh>Refresh</button>
      </div><p role="status" class="notification-message">${escape(errorMessage)}</p>`;
  }

  async function load(nextPage) {
    const rows = await api(`Notifications?$orderby=createdAt%20desc,ID%20desc&$skip=${nextPage * pageSize}&$top=${pageSize + 1}`);
    page = nextPage;
    notifications = rows.value.slice(0, pageSize);
    render(rows.value.length > pageSize);
  }

  panel.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button || busy) return;
    busy = true;
    button.disabled = true;
    const status = panel.querySelector('[role="status"]');
    errorMessage = '';
    status.textContent = '';
    try {
      if (button.hasAttribute('data-open')) await openRequisition(notifications[button.dataset.open].resource);
      else if (button.hasAttribute('data-read')) {
        const notificationID = notifications[button.dataset.read].ID;
        await api('markNotificationRead', { notificationID });
        await load(page);
        const decision = panel.querySelector(`[data-notification="${CSS.escape(notificationID)}"]`);
        (decision ?? panel.querySelector('[data-refresh]')).focus();
        panel.querySelector('[role="status"]').textContent = 'Notification marked as read.';
        void settleIn(decision?.closest('tr'), { distance: 0 });
      } else await load(button.hasAttribute('data-refresh') ? 0 : page + Number(button.dataset.page));
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      button.disabled = false;
    }
  });
  panel.textContent = 'Loading notifications…';
  void load(0).catch(error => { errorMessage = error.message; render(false); });
}
