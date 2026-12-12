import { $, G as jsxRuntime, Z as reactModule } from './index-ixoya-register-resume-20261125.js';

const React = $(reactModule(), 1);
const JSX = jsxRuntime();

function inr(value) {
  return `₹${(Number(value) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

async function adminRequest(path, options = {}) {
  const token = localStorage.getItem('ixoya_admin_token');
  const response = await fetch(`/api${path}`, {
    method: options.method || 'GET',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(token ? { 'X-Admin-Key': token } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { message: text }; }
  if (!response.ok) throw new Error(data.message || `Request failed (${response.status})`);
  return data;
}

function FemaleEarningsPage() {
  const [rows, setRows] = React.useState([]);
  const [query, setQuery] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [status, setStatus] = React.useState('all');
  const [page, setPage] = React.useState(1);
  const [lastPage, setLastPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [enabled, setEnabled] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [busyId, setBusyId] = React.useState(null);
  const [expandedId, setExpandedId] = React.useState(null);
  const [amounts, setAmounts] = React.useState({});
  const [error, setError] = React.useState('');
  const [notice, setNotice] = React.useState('');

  const load = React.useCallback(async (currentPage = page, currentSearch = search) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(currentPage), perPage: '50' });
      if (currentSearch.trim()) params.set('search', currentSearch.trim());
      const result = await adminRequest(`/admin/female-earnings?${params}`);
      setRows(result.users || []);
      setPage(result.page || 1);
      setLastPage(result.lastPage || 1);
      setTotal(result.total || 0);
      setEnabled(Boolean(result.payoutsEnabled));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load female earnings.');
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      load(1, query);
      setSearch(query);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const visibleRows = status === 'all' ? rows : rows.filter(row => row.payoutStatus.toLowerCase() === status);

  async function pay(row) {
    const rawAmount = String(amounts[row.id] ?? row.pendingPayoutInr ?? '').trim();
    const amount = Number(rawAmount);
    if (!Number.isFinite(amount) || amount < 1 || amount > Number(row.pendingPayoutInr)) {
      setError(`Enter ₹1 or more, up to this user's available balance (${inr(row.pendingPayoutInr)}).`);
      return;
    }
    if (!window.confirm(`Send ${inr(amount)} to ${row.name}'s bank account ending ${String(row.bank?.accountNumber || '').slice(-4)}?`)) return;
    setBusyId(row.id);
    setError('');
    setNotice('');
    try {
      const result = await adminRequest(`/admin/female-earnings/${encodeURIComponent(row.id)}/payout`, {
        method: 'POST',
        body: { amount: amount.toFixed(2) },
      });
      setNotice(`${result.message}${result.payout?.gatewayPayoutId ? ` RazorpayX ID: ${result.payout.gatewayPayoutId}.` : ''}`);
      await load(page, search);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not submit the payout.');
      await load(page, search);
    } finally {
      setBusyId(null);
    }
  }

  async function refreshPayout(row) {
    const payout = row.payoutHistory?.find(item => item.gateway === 'razorpayx' && item.status === 'processing');
    if (!payout?.id) return;
    setBusyId(row.id);
    setError('');
    setNotice('');
    try {
      const result = await adminRequest(`/admin/female-earnings/payouts/${payout.id}/refresh`, { method: 'POST' });
      setNotice(result.message || 'Payout status refreshed.');
      await load(page, search);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not refresh payout status.');
    } finally {
      setBusyId(null);
    }
  }

  return JSX.jsxs('div', { className: 'page page-wide admin-page ac-page', children: [
    JSX.jsxs('div', { className: 'ac-page-bar', children: [
      JSX.jsxs('div', { children: [
        JSX.jsx('h1', { children: "Female Users' Earnings & Payout Management" }),
        JSX.jsx('p', { className: 'ac-page-meta', children: 'Call earnings and commissions come from recorded usage; payable balance includes all tracked earnings less paid and in-flight payouts.' }),
      ] }),
      JSX.jsx('button', { type: 'button', className: 'btn btn-soft', onClick: () => load(page, search), disabled: loading, children: 'Refresh' }),
    ] }),
    JSX.jsxs('div', { className: 'admin-filter-row', children: [
      JSX.jsx('input', { className: 'input', type: 'search', value: query, onChange: event => setQuery(event.target.value), placeholder: 'Search ID, name, email or phone', 'aria-label': 'Search female users' }),
      JSX.jsx('select', { className: 'input', value: status, onChange: event => setStatus(event.target.value), 'aria-label': 'Filter payout status', children: [
        JSX.jsx('option', { value: 'all', children: 'All payout statuses' }),
        JSX.jsx('option', { value: 'pending', children: 'Pending' }),
        JSX.jsx('option', { value: 'processing', children: 'Processing' }),
        JSX.jsx('option', { value: 'paid', children: 'Paid' }),
        JSX.jsx('option', { value: 'failed', children: 'Failed' }),
      ] }),
      JSX.jsx('span', { className: 'ac-page-meta', children: `${total} female users` }),
    ] }),
    !enabled ? JSX.jsx('div', { className: 'admin-error', role: 'status', children: 'RazorpayX payouts are not enabled on the server. This page is read-only until the RazorpayX account identifier, credentials and webhook are configured.' }) : null,
    error ? JSX.jsx('div', { className: 'admin-error', role: 'alert', children: error }) : null,
    notice ? JSX.jsx('p', { className: 'admin-ok', role: 'status', children: notice }) : null,
    loading ? JSX.jsx('p', { className: 'muted', children: 'Loading earnings…' }) : null,
    JSX.jsx('div', { className: 'admin-table-wrap ac-table-wrap', style: { overflowX: 'auto' }, children: JSX.jsxs('table', { className: 'admin-table', style: { minWidth: '1500px' }, children: [
      JSX.jsx('thead', { children: JSX.jsxs('tr', { children: [
        'User ID', 'Name', 'Email', 'Phone', 'Total Call Earnings', 'Admin Commission', 'Net Earnings', 'Previously Paid', 'Pending Payout', 'Payout Status', 'Action',
      ].map(label => JSX.jsx('th', { children: label }, label)) }) }),
      JSX.jsx('tbody', { children: visibleRows.map(row => JSX.jsxs(React.Fragment, { children: [
        JSX.jsxs('tr', { children: [
          JSX.jsx('td', { children: row.id }),
          JSX.jsx('td', { children: JSX.jsx('button', { type: 'button', className: 'admin-link', onClick: () => setExpandedId(expandedId === row.id ? null : row.id), children: row.name || '—' }) }),
          JSX.jsx('td', { children: row.email || '—' }),
          JSX.jsx('td', { children: row.phone || '—' }),
          JSX.jsx('td', { children: inr(row.totalCallEarningsInr) }),
          JSX.jsx('td', { children: inr(row.adminCommissionInr) }),
          JSX.jsx('td', { children: inr(row.netCallEarningsInr) }),
          JSX.jsx('td', { children: inr(row.previouslyPaidInr) }),
          JSX.jsx('td', { children: inr(row.pendingPayoutInr) }),
          JSX.jsx('td', { children: JSX.jsx('span', { className: `chip muted status-${row.payoutStatus.toLowerCase()}`, children: row.payoutStatus }) }),
          JSX.jsx('td', { children: JSX.jsxs('div', { className: 'admin-row-actions', children: [
            JSX.jsx('input', { className: 'input', type: 'number', min: '1', max: row.pendingPayoutInr, step: '0.01', value: amounts[row.id] ?? row.pendingPayoutInr ?? '', onChange: event => setAmounts(old => ({ ...old, [row.id]: event.target.value })), placeholder: 'Custom ₹ amount', 'aria-label': `Payout amount for ${row.name}` }),
            JSX.jsx('button', { type: 'button', className: 'btn btn-primary', disabled: !enabled || loading || busyId === row.id || Number(row.pendingPayoutInr) < 1 || row.payoutStatus === 'Processing' || !row.bank?.accountNumber || !row.bank?.ifsc, onClick: () => void pay(row), children: busyId === row.id ? 'Sending…' : 'Pay Now' }),
            row.payoutStatus === 'Processing' && row.payoutHistory?.some(item => item.gateway === 'razorpayx' && item.status === 'processing' && item.gatewayPayoutId) ? JSX.jsx('button', { type: 'button', className: 'btn btn-soft', disabled: busyId === row.id, onClick: () => void refreshPayout(row), children: busyId === row.id ? 'Checking…' : 'Refresh status' }) : null,
          ] }) }),
        ] }, row.id),
        expandedId === row.id ? JSX.jsx('tr', { children: JSX.jsx('td', { colSpan: 11, children: JSX.jsxs('div', { className: 'ac-panel', children: [
          JSX.jsxs('p', { children: [JSX.jsx('strong', { children: 'Bank: ' }), `${row.bank?.legalName || '—'} · ${row.bank?.bankName || '—'} · account ${row.bank?.accountNumber || '—'} · IFSC ${row.bank?.ifsc || '—'}`] }),
          JSX.jsx('h3', { children: 'Call transaction history' }),
          row.callTransactions?.length ? JSX.jsx('div', { className: 'admin-table-wrap', children: JSX.jsxs('table', { className: 'admin-table', children: [
            JSX.jsx('thead', { children: JSX.jsxs('tr', { children: ['Date', 'Type', 'Activity', 'Gross', 'Commission', 'Female net', 'Usage status'].map(label => JSX.jsx('th', { children: label }, label)) }) }),
            JSX.jsx('tbody', { children: row.callTransactions.map(item => JSX.jsxs('tr', { children: [
              JSX.jsx('td', { children: item.at ? new Date(item.at).toLocaleString() : '—' }), JSX.jsx('td', { children: item.kind }), JSX.jsx('td', { children: `${item.label || ''} ${item.detail || ''}` }), JSX.jsx('td', { children: inr(item.gross) }), JSX.jsx('td', { children: inr(item.adminCommission) }), JSX.jsx('td', { children: inr(item.amount) }), JSX.jsx('td', { children: item.status }),
            ] }, item.id)) }),
          ] }) }) : JSX.jsx('p', { className: 'muted', children: 'No paid call activity recorded.' }),
          JSX.jsx('h3', { children: 'Payout transaction history' }),
          row.payoutHistory?.length ? JSX.jsx('div', { className: 'admin-table-wrap', children: JSX.jsxs('table', { className: 'admin-table', children: [
            JSX.jsx('thead', { children: JSX.jsxs('tr', { children: ['Date', 'Amount', 'Status', 'Gateway ID', 'UTR / failure'].map(label => JSX.jsx('th', { children: label }, label)) }) }),
            JSX.jsx('tbody', { children: row.payoutHistory.map(item => JSX.jsxs('tr', { children: [JSX.jsx('td', { children: item.requestedAt ? new Date(item.requestedAt).toLocaleString() : '—' }), JSX.jsx('td', { children: inr(item.amount) }), JSX.jsx('td', { children: item.status }), JSX.jsx('td', { children: item.gatewayPayoutId || '—' }), JSX.jsx('td', { children: item.utr || item.failureReason || '—' })] }, item.id)) }),
          ] }) }) : JSX.jsx('p', { className: 'muted', children: 'No payouts recorded.' }),
        ] }) }) }, `${row.id}-details`) : null,
      ] }, row.id)) }),
    ] }) }),
    !loading && visibleRows.length === 0 ? JSX.jsx('div', { className: 'ac-panel', children: JSX.jsx('p', { className: 'muted', children: 'No female users match this search and status.' }) }) : null,
    JSX.jsxs('div', { className: 'admin-row-actions', children: [
      JSX.jsx('button', { type: 'button', className: 'btn btn-soft', disabled: page <= 1 || loading, onClick: () => load(page - 1, search), children: 'Previous page' }),
      JSX.jsx('span', { className: 'ac-page-meta', children: `Page ${page} of ${lastPage}` }),
      JSX.jsx('button', { type: 'button', className: 'btn btn-soft', disabled: page >= lastPage || loading, onClick: () => load(page + 1, search), children: 'Next page' }),
    ] }),
  ] });
}

export { FemaleEarningsPage };
