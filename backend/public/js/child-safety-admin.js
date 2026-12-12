const byId = (id) => document.getElementById(id);
const status = byId('status');
const filter = byId('filter');
const queue = byId('queue');
const casePanel = byId('case');
const key = localStorage.getItem('ixoya_admin_token');
const safetySession = sessionStorage.getItem('ixoya_child_safety_session');
let page = 1;
let selected = null;
let updating = false;

function label(value) {
  const labels = {
    suspected_underage: 'Suspected underage user',
    child_grooming: 'Child grooming',
    child_exploitation: 'Child sexual abuse and exploitation',
    child_safety: 'Child safety concern',
    inappropriate: 'Inappropriate content',
    inappropriate_content: 'Inappropriate content',
  };
  return labels[value] || value.replaceAll('_', ' ');
}

async function api(path = '', update) {
  const response = await fetch('/api/admin/child-safety' + path, {
    method: update ? 'PATCH' : 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      Accept: 'application/json', 'Content-Type': 'application/json',
      'X-Admin-Key': key, 'X-Child-Safety-Session': safetySession,
    },
    body: update ? JSON.stringify(update) : undefined,
  });
  if (response.status === 401) throw new Error('Sign out and sign in with your admin password.');
  const body = await response.json();
  if (!response.ok) throw new Error(body.message || 'Could not load the case. Try again.');
  return body;
}

function showError(error) {
  status.textContent = error.message;
}

async function loadQueue() {
  const params = new URLSearchParams({ status: filter.value, page, q: byId('search').value });
  for (const field of ['perPage', 'from', 'to', 'sort']) params.set(field, byId(field).value);
  const { reports, urgent } = await api('?' + params);
  queue.hidden = false;
  byId('urgent').textContent = urgent ? urgent + ' urgent to review' : 'No urgent reports awaiting review';
  byId('page').textContent = `${reports.from ?? 0}–${reports.to ?? 0} of ${reports.total}`;
  byId('previous').disabled = reports.current_page <= 1;
  byId('next').disabled = reports.current_page >= reports.last_page;
  byId('reports').replaceChildren(...reports.data.map((report) => {
    const item = document.createElement('tr');
    const button = document.createElement('button');
    const fields = [
      '#' + report.id, '#' + report.reported_user_id, label(report.reason),
      report.priority === 'urgent' ? 'Urgent' : 'Standard', label(report.status),
      new Date(report.created_at).toLocaleString('en-IN'),
    ];
    fields.forEach((value, index) => {
      const cell = item.insertCell();
      cell.textContent = value;
      if (index === 3 && report.priority === 'urgent') cell.className = 'ix-danger';
    });
    button.type = 'button';
    button.textContent = 'Review';
    button.setAttribute('aria-label', 'Review report #' + report.id);
    button.addEventListener('click', () => loadCase(report.id).catch(showError));
    item.insertCell().append(button);
    return item;
  }));
  if (!reports.data.length) {
    const empty = byId('reports').insertRow().insertCell();
    empty.colSpan = 7;
    empty.textContent = 'No reports match these filters.';
  }
}

async function loadCase(id) {
  selected = id;
  const { report, events } = await api('/' + id);
  if (id !== selected) return;
  casePanel.hidden = false;
  byId('case-title').textContent = 'Report #' + id + ' · ' + label(report.reason);
  byId('case-summary').textContent = ['Member #' + report.reported_user_id, label(report.status),
    report.message_id && 'Message #' + report.message_id].filter(Boolean).join(' · ');
  byId('case-details').textContent = report.details || 'No additional details provided.';
  byId('case-status').value = report.status === 'escalated' ? 'investigating' : report.status;
  byId('remove').disabled = !report.message_id;
  byId('events').replaceChildren(...events.map((event) => {
    const row = document.createElement('li');
    row.textContent = [event.at, label(event.action), event.actor, event.metadata.status, event.metadata.contentOutcome,
      event.metadata.authority, event.metadata.reference].filter(Boolean).join(' · ');
    return row;
  }));
}

async function update(body) {
  if (selected === null || updating) return;
  updating = true;
  try {
    const id = selected;
    await api('/' + id, body);
    if (selected === id) await loadCase(id);
    await loadQueue();
    status.textContent = 'Case updated.';
  } catch (error) {
    showError(error);
  } finally {
    updating = false;
  }
}

byId('refresh').onclick = () => loadQueue().catch(showError);
byId('previous').onclick = () => { page--; loadQueue().catch(showError); };
byId('next').onclick = () => { page++; loadQueue().catch(showError); };
for (const field of ['filter', 'search', 'from', 'to', 'sort', 'perPage']) {
  byId(field).onchange = () => { page = 1; loadQueue().catch(showError); };
}
byId('save-status').onclick = () => update({ action: 'change_status', status: byId('case-status').value });
byId('suspend').onclick = () => {
  if (confirm('Suspend the reported account and revoke its sessions?')) void update({ action: 'suspend' });
};
byId('remove').onclick = () => {
  if (confirm('Remove the reported message and preserve a restricted evidence copy?')) void update({ action: 'remove_content' });
};
byId('referral').onsubmit = (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  void update({ action: 'record_referral', authority: form.get('authority'), reference: form.get('reference') });
};

if (key && safetySession) {
  loadQueue().catch(showError);
  setInterval(() => { if (!document.hidden && !updating) loadQueue().catch(showError); }, 30000);
} else {
  status.textContent = 'Sign out and sign in with your admin password to view reports.';
}
