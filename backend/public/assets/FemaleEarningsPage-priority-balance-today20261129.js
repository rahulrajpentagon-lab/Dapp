import { $, G as jsxRuntime, Z as reactModule } from './index-ixoya-no-otp-20261125.js?v=20261211-chat-exact';

const React = $(reactModule(), 1);
const JSX = jsxRuntime();

function inr(value) {
  return `₹${(Number(value) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function dateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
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
  const [dateTo, setDateTo] = React.useState(() => dateInputValue(new Date()));
  const [dateFrom, setDateFrom] = React.useState(() => {
    const date = new Date();
    date.setDate(date.getDate() - 29);
    return dateInputValue(date);
  });
  const [settlement, setSettlement] = React.useState(null);

  const load = React.useCallback(async (currentPage = page, currentSearch = search) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(currentPage), perPage: '50' });
      if (currentSearch.trim()) params.set('search', currentSearch.trim());
      const settlementParams = new URLSearchParams({ from: dateFrom, to: dateTo });
      const [result, settlementResult] = await Promise.all([
        adminRequest(`/admin/female-earnings?${params}`),
        adminRequest(`/admin/female-earnings/settlements?${settlementParams}`),
      ]);
      setRows(result.users || []);
      setPage(result.page || 1);
      setLastPage(result.lastPage || 1);
      setTotal(result.total || 0);
      setEnabled(Boolean(result.payoutsEnabled));
      setSettlement(settlementResult);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load female earnings.');
    } finally {
      setLoading(false);
    }
  }, [page, search, dateFrom, dateTo]);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      load(1, query);
      setSearch(query);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, dateFrom, dateTo]);

  const visibleRows = (status === 'all' ? rows : rows.filter(row => row.payoutStatus.toLowerCase() === status))
    .slice()
    .sort((left, right) => {
      const leftPending = Number(left.pendingPayoutInr) || 0;
      const rightPending = Number(right.pendingPayoutInr) || 0;
      const leftAvailable = Number(left.availableBalanceInr) || 0;
      const rightAvailable = Number(right.availableBalanceInr) || 0;
      const leftEarned = Number(left.netEarningsInr) || 0;
      const rightEarned = Number(right.netEarningsInr) || 0;
      const leftActive = leftPending > 0 || left.payoutStatus === 'Processing';
      const rightActive = rightPending > 0 || right.payoutStatus === 'Processing';
      const leftHasActivity = leftActive || leftAvailable > 0 || leftEarned > 0;
      const rightHasActivity = rightActive || rightAvailable > 0 || rightEarned > 0;
      if (leftHasActivity !== rightHasActivity) return leftHasActivity ? -1 : 1;
      if (leftActive !== rightActive) return leftActive ? -1 : 1;
      return rightAvailable - leftAvailable || rightPending - leftPending || rightEarned - leftEarned || String(left.name || '').localeCompare(String(right.name || ''));
    });
  const settlementTotals = settlement?.totals || {};

  async function pay(row) {
    const rawAmount = String(amounts[row.id] ?? row.availableBalanceInr ?? '').trim();
    const amount = Number(rawAmount);
    if (!Number.isFinite(amount) || amount < 1 || amount > Number(row.availableBalanceInr)) {
      setError(`Enter ₹1 or more, up to this user's available balance (${inr(row.availableBalanceInr)}).`);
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

  return JSX.jsxs('div', { className: 'page page-wide admin-page ac-page female-earnings-dashboard', children: [
    JSX.jsxs('div', { className: 'ac-page-bar', children: [
      JSX.jsxs('div', { children: [
        JSX.jsx('h1', { children: "Female Users' Earnings & Payout Management" }),
        JSX.jsx('p', { className: 'ac-page-meta', children: 'Daily earnings, commission, paid amounts, pending payouts and available balances, reconciled against the earnings and payout ledgers.' }),
      ] }),
      JSX.jsx('button', { type: 'button', className: 'btn btn-soft', onClick: () => load(page, search), disabled: loading, children: 'Refresh' }),
    ] }),
    JSX.jsxs('div', { className: 'admin-filter-row female-earnings-filters', children: [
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
    JSX.jsxs('div', { className: 'admin-filter-row female-earnings-date-filters', children: [
      JSX.jsx('label', { className: 'ac-page-meta', children: 'Settlement period from' }),
      JSX.jsx('input', { className: 'input', type: 'date', value: dateFrom, max: dateTo, onChange: event => setDateFrom(event.target.value) }),
      JSX.jsx('label', { className: 'ac-page-meta', children: 'to' }),
      JSX.jsx('input', { className: 'input', type: 'date', value: dateTo, min: dateFrom, max: dateInputValue(new Date()), onChange: event => setDateTo(event.target.value) }),
    ] }),
    !enabled ? JSX.jsx('div', { className: 'admin-error', role: 'status', children: 'RazorpayX payouts are not enabled on the server. This page is read-only until the RazorpayX account identifier, credentials and webhook are configured.' }) : null,
    error ? JSX.jsx('div', { className: 'admin-error', role: 'alert', children: error }) : null,
    notice ? JSX.jsx('p', { className: 'admin-ok', role: 'status', children: notice }) : null,
    loading ? JSX.jsx('p', { className: 'muted', children: 'Loading earnings…' }) : null,
    JSX.jsxs('div', { className: 'ac-mini-kpi female-earnings-kpis', children: [
      JSX.jsxs('div', { className: 'ac-mini', children: [JSX.jsx('span', { children: 'Gross earned (period)' }), JSX.jsx('strong', { children: inr(settlementTotals.grossEarningsInr) })] }),
      JSX.jsxs('div', { className: 'ac-mini', children: [JSX.jsx('span', { children: 'Admin commission' }), JSX.jsx('strong', { children: inr(settlementTotals.adminCommissionInr) })] }),
      JSX.jsxs('div', { className: 'ac-mini', children: [JSX.jsx('span', { children: 'Net earned (period)' }), JSX.jsx('strong', { children: inr(settlementTotals.netEarningsInr) })] }),
      JSX.jsxs('div', { className: 'ac-mini ok', children: [JSX.jsx('span', { children: 'Paid out (period)' }), JSX.jsx('strong', { children: inr(settlementTotals.payoutsSettledInr) })] }),
      JSX.jsxs('div', { className: 'ac-mini warn', children: [JSX.jsx('span', { children: 'Pending payout (all dates)' }), JSX.jsx('strong', { children: inr(settlementTotals.pendingPayoutInr) })] }),
      JSX.jsxs('div', { className: 'ac-mini ok', children: [JSX.jsx('span', { children: 'Available balance (all dates)' }), JSX.jsx('strong', { children: inr(settlementTotals.availableBalanceInr) })] }),
      JSX.jsxs('div', { className: 'ac-mini', children: [JSX.jsx('span', { children: 'RazorpayX total account balance' }), JSX.jsx('strong', { children: settlement?.razorpayBalance?.available ? inr(settlement.razorpayBalance.totalBalanceInr) : 'Not available' }), settlement?.razorpayBalance?.available ? JSX.jsx('small', { children: `Available to pay: ${inr(settlement.razorpayBalance.availableBalanceInr)}${settlement.razorpayBalance.refreshedAt ? ` · refreshed ${new Date(settlement.razorpayBalance.refreshedAt).toLocaleString('en-IN')}` : ''}` }) : null] }),
      JSX.jsxs('div', { className: 'ac-mini ok', children: [JSX.jsx('span', { children: `Razorpay received today (${settlement?.todayRazorpayPayments?.date || dateInputValue(new Date())})` }), JSX.jsx('strong', { children: inr(settlement?.todayRazorpayPayments?.amountInr) }), JSX.jsx('small', { children: `${settlement?.todayRazorpayPayments?.count || 0} successful payments · excludes demo payments` })] }),
    ] }),
    JSX.jsxs('section', { className: 'ac-panel', children: [
      JSX.jsxs('div', { className: 'ac-page-bar', children: [
        JSX.jsxs('div', { children: [JSX.jsx('h2', { children: 'Daily settlement plan' }), JSX.jsx('p', { className: 'ac-page-meta', children: 'Payouts are allocated to the oldest earned days first. “Paid out” is the actual bank settlement date.' })] }),
        JSX.jsx('span', { className: 'ac-page-meta', children: `${settlement?.from || dateFrom} to ${settlement?.to || dateTo}` }),
      ] }),
      JSX.jsx('div', { className: 'admin-table-wrap ac-table-wrap female-earnings-daily-wrap', style: { overflowX: 'auto' }, children: JSX.jsxs('table', { className: 'admin-table', style: { minWidth: '1080px' }, children: [
        JSX.jsx('thead', { children: JSX.jsxs('tr', { children: ['Date', 'Total earned', 'Admin commission', 'Net to women', 'Paid from day', 'Pending', 'Processing', 'Available', 'Payouts sent that day', 'Status'].map(label => JSX.jsx('th', { children: label }, label)) }) }),
        JSX.jsx('tbody', { children: (settlement?.days || []).slice().reverse().map(day => JSX.jsxs('tr', { children: [
          JSX.jsx('td', { children: day.date === dateInputValue(new Date()) ? 'Today' : new Date(`${day.date}T12:00:00`).toLocaleDateString('en-IN') }),
          JSX.jsx('td', { children: inr(day.grossEarningsInr) }),
          JSX.jsx('td', { children: inr(day.adminCommissionInr) }),
          JSX.jsx('td', { children: inr(day.netEarningsInr) }),
          JSX.jsx('td', { children: inr(day.paidFromEarningsInr) }),
          JSX.jsx('td', { children: inr(day.pendingPayoutInr) }),
          JSX.jsx('td', { children: inr(day.processingPayoutInr) }),
          JSX.jsx('td', { children: inr(day.availableBalanceInr) }),
          JSX.jsx('td', { children: `${inr(day.payoutsSettledInr)} (${day.payoutsSettledCount || 0})` }),
          JSX.jsx('td', { children: JSX.jsx('span', { className: `chip muted status-${String(day.status || '').toLowerCase()}`, children: day.status || '—' }) }),
        ] }, day.date)) }),
      ] }) }),
    ] }),
    JSX.jsx('div', { className: 'admin-table-wrap ac-table-wrap female-earnings-users-wrap', style: { overflowX: 'auto' }, children: JSX.jsxs('table', { className: 'admin-table', style: { minWidth: '1240px' }, children: [
      JSX.jsx('thead', { children: JSX.jsxs('tr', { children: [
        'User ID', 'Name', 'Email', 'Phone', 'Total Earnings (gross)', 'Admin Commission', 'Net Earnings', 'Previously Paid', 'Pending Payout', 'Available Balance', 'Payout Status', 'Action',
      ].map(label => JSX.jsx('th', { children: label }, label)) }) }),
      JSX.jsx('tbody', { children: visibleRows.map(row => JSX.jsxs(React.Fragment, { children: [
        JSX.jsxs('tr', { children: [
          JSX.jsx('td', { 'data-label': 'User ID', children: row.id }),
          JSX.jsx('td', { 'data-label': 'Name', children: JSX.jsx('button', { type: 'button', className: 'admin-link', onClick: () => setExpandedId(expandedId === row.id ? null : row.id), children: row.name || '—' }) }),
          JSX.jsx('td', { 'data-label': 'Email', children: row.email || '—' }),
          JSX.jsx('td', { 'data-label': 'Phone', children: row.phone || '—' }),
          JSX.jsx('td', { 'data-label': 'Total earned', children: inr(row.totalEarningsInr) }),
          JSX.jsx('td', { 'data-label': 'Commission', children: inr(row.adminCommissionInr) }),
          JSX.jsx('td', { 'data-label': 'Net earnings', children: inr(row.netEarningsInr) }),
          JSX.jsx('td', { 'data-label': 'Paid previously', children: inr(row.previouslyPaidInr) }),
          JSX.jsx('td', { 'data-label': 'Pending payout', children: inr(row.pendingPayoutInr) }),
          JSX.jsx('td', { 'data-label': 'Available', children: inr(row.availableBalanceInr) }),
          JSX.jsx('td', { 'data-label': 'Status', children: JSX.jsx('span', { className: `chip muted status-${row.payoutStatus.toLowerCase()}`, children: row.payoutStatus }) }),
          JSX.jsx('td', { 'data-label': 'Transfer', children: JSX.jsxs('div', { className: 'admin-row-actions', children: [
            JSX.jsx('input', { className: 'input', type: 'number', min: '1', max: row.availableBalanceInr, step: '0.01', value: amounts[row.id] ?? row.availableBalanceInr ?? '', onChange: event => setAmounts(old => ({ ...old, [row.id]: event.target.value })), placeholder: 'Custom ₹ amount', 'aria-label': `Payout amount for ${row.name}` }),
            JSX.jsx('button', { type: 'button', className: 'btn btn-primary', disabled: !enabled || loading || busyId === row.id || Number(row.availableBalanceInr) < 1 || row.payoutStatus === 'Processing' || !row.bank?.accountNumber || !row.bank?.ifsc, onClick: () => void pay(row), children: busyId === row.id ? 'Sending…' : 'Pay available' }),
            row.payoutStatus === 'Processing' && row.payoutHistory?.some(item => item.gateway === 'razorpayx' && item.status === 'processing' && item.gatewayPayoutId) ? JSX.jsx('button', { type: 'button', className: 'btn btn-soft', disabled: busyId === row.id, onClick: () => void refreshPayout(row), children: busyId === row.id ? 'Checking…' : 'Refresh status' }) : null,
          ] }) }),
        ] }, row.id),
        expandedId === row.id ? JSX.jsx('tr', { className: 'female-earnings-expanded-row', children: JSX.jsx('td', { className: 'female-earnings-expansion-cell', colSpan: 12, children: JSX.jsxs('div', { className: 'ac-panel female-earnings-details', children: [
          JSX.jsxs('p', { children: [JSX.jsx('strong', { children: 'Bank: ' }), `${row.bank?.legalName || '—'} · ${row.bank?.bankName || '—'} · account ${row.bank?.accountNumber || '—'} · IFSC ${row.bank?.ifsc || '—'}`] }),
          JSX.jsx('h3', { children: 'Daily earnings and settlement balance' }),
          row.dailyEarnings?.length ? JSX.jsx('div', { className: 'admin-table-wrap', children: JSX.jsxs('table', { className: 'admin-table', children: [
            JSX.jsx('thead', { children: JSX.jsxs('tr', { children: ['Date', 'Gross', 'Commission', 'Net', 'Paid', 'Pending', 'Processing', 'Available'].map(label => JSX.jsx('th', { children: label }, label)) }) }),
            JSX.jsx('tbody', { children: row.dailyEarnings.slice().reverse().map(day => JSX.jsxs('tr', { children: [JSX.jsx('td', { children: day.date }), JSX.jsx('td', { children: inr(day.gross) }), JSX.jsx('td', { children: inr(day.adminCommission) }), JSX.jsx('td', { children: inr(day.total) }), JSX.jsx('td', { children: inr(day.paidFromEarningsInr) }), JSX.jsx('td', { children: inr(day.pendingPayoutInr) }), JSX.jsx('td', { children: inr(day.processingPayoutInr) }), JSX.jsx('td', { children: inr(day.availableBalanceInr) })] }, day.date)) }),
          ] }) }) : JSX.jsx('p', { className: 'muted', children: 'No daily earnings recorded.' }),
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
