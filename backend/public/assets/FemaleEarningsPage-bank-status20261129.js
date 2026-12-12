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
    cache: 'no-store',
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
  const [dailyPlanExpanded, setDailyPlanExpanded] = React.useState(false);
  const [amounts, setAmounts] = React.useState({});
  const [error, setError] = React.useState('');
  const [notice, setNotice] = React.useState('');
  const [dateTo, setDateTo] = React.useState(() => dateInputValue(new Date()));
  const [dateFrom, setDateFrom] = React.useState(dateTo);
  const [settlement, setSettlement] = React.useState(null);
  const loadSequence = React.useRef(0);
  const payoutInFlight = React.useRef(false);
  const payoutRequests = React.useRef(new Map());

  const load = React.useCallback(async (currentPage = page, currentSearch = search) => {
    const sequence = ++loadSequence.current;
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(currentPage), perPage: '50' });
      if (currentSearch.trim()) params.set('search', currentSearch.trim());
      const settlementParams = new URLSearchParams({ from: dateFrom, to: dateTo });
      const outcomes = await Promise.allSettled([
        adminRequest(`/admin/female-earnings?${params}`).then(result => {
          if (sequence !== loadSequence.current) return;
          setRows(result.users || []);
          setPage(result.page || 1);
          setLastPage(result.lastPage || 1);
          setTotal(result.total || 0);
          setEnabled(Boolean(result.payoutsEnabled));
          setLoading(false);
        }),
        adminRequest(`/admin/female-earnings/settlements?${settlementParams}`).then(result => {
          if (sequence === loadSequence.current) setSettlement(result);
        }),
      ]);
      const failure = outcomes.find(outcome => outcome.status === 'rejected');
      if (failure) throw failure.reason;
    } catch (reason) {
      if (sequence === loadSequence.current) setError(reason instanceof Error ? reason.message : 'Could not load female earnings.');
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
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

  const payoutStatusLabel = row => {
    const hasLedgerActivity = Number(row.totalEarningsInr) > 0 || Number(row.previouslyPaidInr) > 0 || Number(row.pendingPayoutInr) > 0 || Number(row.availableBalanceInr) > 0;
    return !hasLedgerActivity ? 'No dues' : row.payoutStatus;
  };
  const visibleRows = (status === 'all' ? rows : rows.filter(row => payoutStatusLabel(row).toLowerCase().replace(/\s+/g, '-') === status))
    .slice()
    .sort((left, right) => {
      const leftPending = Number(left.pendingPayoutInr) || 0;
      const rightPending = Number(right.pendingPayoutInr) || 0;
      const leftAvailable = Number(left.availableBalanceInr) || 0;
      const rightAvailable = Number(right.availableBalanceInr) || 0;
      const leftEarned = Number(left.netEarningsInr) || 0;
      const rightEarned = Number(right.netEarningsInr) || 0;
      const leftActive = leftPending > 0 || payoutStatusLabel(left) === 'Processing';
      const rightActive = rightPending > 0 || payoutStatusLabel(right) === 'Processing';
      const leftHasActivity = leftActive || leftAvailable > 0 || leftEarned > 0;
      const rightHasActivity = rightActive || rightAvailable > 0 || rightEarned > 0;
      if (leftHasActivity !== rightHasActivity) return leftHasActivity ? -1 : 1;
      if (leftActive !== rightActive) return leftActive ? -1 : 1;
      return rightAvailable - leftAvailable || rightPending - leftPending || rightEarned - leftEarned || String(left.name || '').localeCompare(String(right.name || ''));
    });
  const settlementTotals = settlement?.totals || {};
  const recentDays = (settlement?.days || []).slice(-7);
  const recentDayMax = Math.max(0, ...recentDays.map(day => Number(day.netEarningsInr) || 0));
  const paidForProgress = Number(settlementTotals.payoutsSettledInr) || 0;
  const unpaidForProgress = (Number(settlementTotals.pendingPayoutInr) || 0) + (Number(settlementTotals.availableBalanceInr) || 0);
  const payoutProgress = paidForProgress + unpaidForProgress > 0
    ? Math.min(100, Math.round((paidForProgress / (paidForProgress + unpaidForProgress)) * 100))
    : 0;

  async function pay(row) {
    if (payoutInFlight.current) return;
    const rawAmount = String(amounts[row.id] ?? row.availableBalanceInr ?? '').trim();
    const amount = Number(rawAmount);
    if (!Number.isFinite(amount) || amount < 1 || amount > Number(row.availableBalanceInr)) {
      setError(`Enter ₹1 or more, up to this user's available balance (${inr(row.availableBalanceInr)}).`);
      return;
    }
    let transferId;
    if (enabled) {
      if (!window.confirm(`Send ${inr(amount)} to ${row.name}'s bank account ending ${String(row.bank?.accountLast4 || '').slice(-4)}?`)) return;
    } else {
      transferId = window.prompt('After completing the bank transfer, enter its unique UTR or transfer reference:');
      if (transferId === null) return;
      transferId = transferId.trim();
      if (transferId.length < 4) {
        setError('Enter a transfer reference with at least 4 characters.');
        return;
      }
      if (!window.confirm(`Confirm you have already transferred ${inr(amount)} to ${row.name}. This will record the payout as paid; Ixoya will not send the money.`)) return;
    }
    payoutInFlight.current = true;
    setBusyId(row.id);
    setError('');
    setNotice('');
    try {
      const key = row.id + ':' + amount.toFixed(2);
      if (enabled && !payoutRequests.current.has(key)) payoutRequests.current.set(key, crypto.randomUUID());
      const result = await adminRequest(`/admin/female-earnings/${encodeURIComponent(row.id)}/${enabled ? 'payout' : 'manual-payout'}`, {
        method: 'POST',
        body: enabled
          ? { amount: amount.toFixed(2), requestId: payoutRequests.current.get(key) }
          : { amount: amount.toFixed(2), transferId, confirmed: true },
      });
      if (enabled) payoutRequests.current.delete(key);
      if (!enabled && result.payout?.status === 'paid') {
        const settledAmount = Number(result.payout.amount);
        ++loadSequence.current;
        setRows(current => current.map(member => {
          if (member.id !== row.id) return member;
          const remaining = Math.max(0, Math.round((Number(member.availableBalanceInr) - settledAmount) * 100) / 100);
          return {
            ...member,
            availableBalanceInr: remaining,
            previouslyPaidInr: Math.round((Number(member.previouslyPaidInr) + settledAmount) * 100) / 100,
            payoutStatus: remaining >= 1 ? 'Partially paid' : 'Paid',
          };
        }));
        setAmounts(current => {
          const next = { ...current };
          delete next[row.id];
          return next;
        });
      }
      setNotice(result.message);
      await load(page, search);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Could not submit the payout.';
      await load(page, search);
      setError(message);
    } finally {
      payoutInFlight.current = false;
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
    JSX.jsxs('div', { className: 'admin-filter-row female-earnings-filters', children: [
      JSX.jsx('input', { className: 'input', type: 'search', value: query, onChange: event => setQuery(event.target.value), placeholder: 'Search ID, name, email or phone', 'aria-label': 'Search female users' }),
      JSX.jsx('select', { className: 'input', value: status, onChange: event => setStatus(event.target.value), 'aria-label': 'Filter payout status', children: [
        JSX.jsx('option', { value: 'all', children: 'All payout statuses' }),
        JSX.jsx('option', { value: 'pending', children: 'Pending' }),
        JSX.jsx('option', { value: 'processing', children: 'Processing' }),
        JSX.jsx('option', { value: 'paid', children: 'Paid' }),
        JSX.jsx('option', { value: 'partially-paid', children: 'Partially paid' }),
        JSX.jsx('option', { value: 'failed', children: 'Failed' }),
        JSX.jsx('option', { value: 'no-dues', children: 'No dues' }),
      ] }),
      JSX.jsx('span', { className: 'female-earnings-period-label', children: 'Period' }),
      JSX.jsx('input', { className: 'input female-earnings-date-from', type: 'date', value: dateFrom, max: dateTo, 'aria-label': 'Settlement period start', onChange: event => setDateFrom(event.target.value) }),
      JSX.jsx('span', { className: 'female-earnings-period-to', children: 'to' }),
      JSX.jsx('input', { className: 'input female-earnings-date-to', type: 'date', value: dateTo, min: dateFrom, max: dateInputValue(new Date()), 'aria-label': 'Settlement period end', onChange: event => setDateTo(event.target.value) }),
      JSX.jsx('span', { className: 'ac-page-meta', children: `${total} female users` }),
    ] }),
    error ? JSX.jsx('div', { className: 'admin-error', role: 'alert', children: error }) : null,
    notice ? JSX.jsx('p', { className: 'admin-ok', role: 'status', children: notice }) : null,
    loading ? JSX.jsx('p', { className: 'muted', children: 'Loading earnings…' }) : null,
    JSX.jsxs('div', { className: 'ac-mini-kpi female-earnings-kpis', children: [
      JSX.jsxs('div', { className: 'ac-mini fe-kpi-net', children: [JSX.jsx('span', { children: 'Net earned (period)' }), JSX.jsx('strong', { children: inr(settlementTotals.netEarningsInr) }), JSX.jsx('small', { children: 'After admin commission' })] }),
      JSX.jsxs('div', { className: 'ac-mini', children: [JSX.jsx('span', { children: 'Gross earned (period)' }), JSX.jsx('strong', { children: inr(settlementTotals.grossEarningsInr) }), JSX.jsx('small', { children: 'Total billed to men' })] }),
      JSX.jsxs('div', { className: 'ac-mini fe-kpi-commission', children: [JSX.jsx('span', { children: 'Admin commission' }), JSX.jsx('strong', { children: inr(settlementTotals.adminCommissionInr) }), JSX.jsx('small', { children: 'Platform share from gross' })] }),
      JSX.jsxs('div', { className: 'ac-mini fe-kpi-paid', children: [JSX.jsx('span', { children: 'Paid out (period)' }), JSX.jsx('strong', { children: inr(settlementTotals.payoutsSettledInr) }), JSX.jsx('small', { children: 'Actual bank settlements' })] }),
      JSX.jsxs('div', { className: 'ac-mini fe-kpi-pending', children: [JSX.jsx('span', { children: 'Pending payout (all dates)' }), JSX.jsx('strong', { children: inr(settlementTotals.pendingPayoutInr) }), JSX.jsx('small', { children: 'Requested, not yet sent' })] }),
      JSX.jsxs('div', { className: 'ac-mini fe-kpi-available', children: [JSX.jsx('span', { children: 'Available balance (all dates)' }), JSX.jsx('strong', { children: inr(settlementTotals.availableBalanceInr) }), JSX.jsx('small', { children: 'Ready to be paid' })] }),
      JSX.jsxs('div', { className: 'ac-mini fe-kpi-razorpay', children: [JSX.jsx('span', { children: 'RazorpayX account balance' }), JSX.jsx('strong', { children: settlement?.razorpayBalance?.available ? inr(settlement.razorpayBalance.totalBalanceInr) : 'Not available' }), settlement?.razorpayBalance?.available ? JSX.jsx('small', { children: `Available to pay: ${inr(settlement.razorpayBalance.availableBalanceInr)}${settlement.razorpayBalance.refreshedAt ? ` · refreshed ${new Date(settlement.razorpayBalance.refreshedAt).toLocaleString('en-IN')}` : ''}` }) : JSX.jsx('small', { children: 'Balance not returned by RazorpayX' })] }),
      JSX.jsxs('div', { className: 'ac-mini fe-kpi-received', children: [JSX.jsx('span', { children: `Received today (${settlement?.todayRazorpayPayments?.date || dateInputValue(new Date())})` }), JSX.jsx('strong', { children: inr(settlement?.todayRazorpayPayments?.amountInr) }), JSX.jsx('small', { children: `${settlement?.todayRazorpayPayments?.count || 0} successful payments · demo excluded` })] }),
    ] }),
    JSX.jsxs('section', { className: 'female-earnings-insights', children: [
      JSX.jsxs('div', { className: 'female-earnings-insight-card female-earnings-chart-card', children: [
        JSX.jsxs('div', { children: [JSX.jsx('h2', { children: 'Net earnings, recent days' }), JSX.jsx('p', { children: 'What women earned after commission' })] }),
        JSX.jsx('div', { className: 'female-earnings-chart', role: 'img', 'aria-label': 'Net earnings for the last seven days', children: recentDays.map(day => {
          const value = Number(day.netEarningsInr) || 0;
          const barHeight = recentDayMax > 0 ? Math.max(value > 0 ? 5 : 1, (value / recentDayMax) * 100) : 1;
          const dayLabel = day.date === dateInputValue(new Date()) ? 'Today' : new Date(`${day.date}T12:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit' });
          return JSX.jsxs('div', { className: 'female-earnings-chart-column', children: [JSX.jsx('strong', { children: value > 0 ? inr(value) : '—' }), JSX.jsx('div', { className: 'female-earnings-bar-track', children: JSX.jsx('span', { className: 'female-earnings-bar', style: { height: `${barHeight}%` } }) }), JSX.jsx('span', { className: 'female-earnings-chart-date', children: dayLabel })] }, day.date);
        }) }),
      ] }),
      JSX.jsxs('div', { className: 'female-earnings-insight-card female-earnings-progress-card', children: [
        JSX.jsxs('div', { children: [JSX.jsx('h2', { children: 'Payout progress' }), JSX.jsx('p', { children: 'Paid vs. still to pay' })] }),
        JSX.jsx('strong', { className: 'female-earnings-progress-label', children: `${payoutProgress}% paid` }),
        JSX.jsx('div', { className: 'female-earnings-progress-track', children: JSX.jsx('span', { style: { width: `${payoutProgress}%` } }) }),
        JSX.jsxs('div', { className: 'female-earnings-progress-row', children: [JSX.jsx('span', { children: 'Net earned' }), JSX.jsx('strong', { children: inr(settlementTotals.netEarningsInr) })] }),
        JSX.jsxs('div', { className: 'female-earnings-progress-row', children: [JSX.jsx('span', { children: 'Paid out' }), JSX.jsx('strong', { children: inr(settlementTotals.paidFromEarningsInr) })] }),
        JSX.jsxs('div', { className: 'female-earnings-progress-row', children: [JSX.jsx('span', { children: 'Ready to pay' }), JSX.jsx('strong', { children: inr(settlementTotals.availableBalanceInr) })] }),
      ] }),
    ] }),
    JSX.jsxs('section', { className: 'ac-panel female-earnings-settlement-panel', children: [
      JSX.jsxs('button', { type: 'button', className: 'female-earnings-settlement-toggle', 'aria-expanded': dailyPlanExpanded, 'aria-controls': 'female-earnings-daily-content', onClick: () => setDailyPlanExpanded(expanded => !expanded), children: [
        JSX.jsxs('span', { className: 'female-earnings-settlement-copy', children: [
          JSX.jsx('span', { className: 'female-earnings-settlement-title', role: 'heading', 'aria-level': 2, children: 'Daily settlement plan' }),
          JSX.jsx('span', { className: 'female-earnings-settlement-description', children: 'Payouts are allocated to the oldest earned days first. “Paid out” is the actual bank settlement date.' }),
        ] }),
        JSX.jsxs('span', { className: 'female-earnings-settlement-meta', children: [
          JSX.jsx('span', { children: `${settlement?.from || dateFrom} to ${settlement?.to || dateTo}` }),
          JSX.jsx('span', { className: 'female-earnings-settlement-indicator', 'aria-hidden': true, children: dailyPlanExpanded ? '−' : '+' }),
        ] }),
      ] }),
      JSX.jsx('div', { id: 'female-earnings-daily-content', className: 'admin-table-wrap ac-table-wrap female-earnings-daily-wrap', style: { overflowX: 'auto', display: dailyPlanExpanded ? 'block' : 'none' }, 'aria-hidden': !dailyPlanExpanded, children: JSX.jsxs('table', { className: 'admin-table', style: { minWidth: '1080px' }, children: [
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
    JSX.jsxs('section', { className: 'female-earnings-users-panel', children: [
      JSX.jsxs('div', { className: 'female-earnings-users-heading', children: [JSX.jsx('h2', { children: 'Women’s balances' }), JSX.jsx('p', { children: 'Enter an amount to pay part or all of an available balance.' })] }),
      JSX.jsx('div', { className: 'admin-table-wrap ac-table-wrap female-earnings-users-wrap', style: { overflowX: 'auto' }, children: JSX.jsxs('table', { className: 'admin-table', style: { minWidth: '1220px' }, children: [
      JSX.jsx('thead', { children: JSX.jsxs('tr', { children: [
        'Woman', 'Gross', 'Commission', 'Net', 'Paid', 'Pending', 'Available', 'Bank details', 'Payout status', 'Action',
      ].map(label => JSX.jsx('th', { children: label }, label)) }) }),
      JSX.jsx('tbody', { children: visibleRows.map(row => JSX.jsxs(React.Fragment, { children: [
        JSX.jsxs('tr', { children: [
          JSX.jsx('td', { 'data-label': 'Woman', children: JSX.jsxs('div', { className: 'female-earnings-user', children: [
            JSX.jsx('span', { className: 'female-earnings-avatar', children: String(row.name || 'W').trim().charAt(0).toUpperCase() }),
            JSX.jsxs('div', { className: 'female-earnings-user-copy', children: [
              JSX.jsxs('div', { className: 'female-earnings-user-name', children: [JSX.jsx('button', { type: 'button', className: 'admin-link', onClick: () => setExpandedId(expandedId === row.id ? null : row.id), children: row.name || '—' }), JSX.jsx('span', { className: 'female-earnings-user-id', children: `#${row.id}` })] }),
              JSX.jsx('span', { className: 'female-earnings-user-email', children: row.email || '—' }),
              JSX.jsx('span', { className: 'female-earnings-user-phone', children: row.phone || '—' }),
            ] }),
          ] }) }),
          JSX.jsx('td', { 'data-label': 'Gross', children: inr(row.totalEarningsInr) }),
          JSX.jsx('td', { 'data-label': 'Commission', children: inr(row.adminCommissionInr) }),
          JSX.jsx('td', { 'data-label': 'Net', children: inr(row.netEarningsInr) }),
          JSX.jsx('td', { 'data-label': 'Paid', children: inr(row.previouslyPaidInr) }),
          JSX.jsx('td', { 'data-label': 'Pending', children: JSX.jsxs(React.Fragment, { children: [inr(row.pendingPayoutInr), row.processingPayoutInr ? JSX.jsx('small', { children: ' Processing: ' + inr(row.processingPayoutInr) }) : null] }) }),
          JSX.jsx('td', { 'data-label': 'Available', children: inr(row.availableBalanceInr) }),
          JSX.jsx('td', { 'data-label': 'Bank details', children: row.bank?.accountLast4 && row.bank?.ifsc ? JSX.jsx('span', { className: 'female-earnings-bank-status bank-complete', title: 'Saved account number and IFSC are present', children: 'Details saved' }) : JSX.jsx('span', { className: 'female-earnings-bank-status bank-incomplete', title: 'Saved bank details are required for payouts sent through Ixoya', children: 'Incomplete' }) }),
          JSX.jsx('td', { 'data-label': 'Payout status', children: JSX.jsx('span', { className: `female-earnings-status status-${payoutStatusLabel(row).toLowerCase().replace(/\s+/g, '-')}`, children: payoutStatusLabel(row) }) }),
          JSX.jsx('td', { 'data-label': 'Transfer', children: JSX.jsxs('div', { className: 'admin-row-actions female-earnings-transfer', children: [
            JSX.jsx('input', { className: 'input', type: 'number', min: '1', max: row.availableBalanceInr, step: '0.01', value: amounts[row.id] ?? row.availableBalanceInr ?? '', onChange: event => setAmounts(old => ({ ...old, [row.id]: event.target.value })), placeholder: 'Custom ₹ amount', 'aria-label': `Payout amount for ${row.name}` }),
            JSX.jsx('button', { type: 'button', className: 'btn btn-primary', title: enabled ? 'Pay the entered amount to the saved bank account' : 'Record a bank transfer that you have already completed', 'aria-label': `${enabled ? 'Pay' : 'Record paid for'} ${row.name}'s available earnings`, disabled: loading || busyId !== null || Number(row.availableBalanceInr) < 1 || row.activeWithdrawal || (enabled && (row.payoutVerificationRequired || !row.bank?.accountLast4 || !/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(row.bank?.ifsc || ''))), onClick: () => void pay(row), children: busyId === row.id ? (enabled ? 'Sending…' : 'Recording…') : (enabled ? 'Pay' : 'Record paid') }),
            row.payoutStatus === 'Processing' && row.payoutHistory?.some(item => item.gateway === 'razorpayx' && item.status === 'processing' && item.gatewayPayoutId) ? JSX.jsx('button', { type: 'button', className: 'btn btn-soft', disabled: busyId === row.id, onClick: () => void refreshPayout(row), children: busyId === row.id ? 'Checking…' : 'Refresh status' }) : null,
          ] }) }),
        ] }, row.id),
        expandedId === row.id ? JSX.jsx('tr', { className: 'female-earnings-expanded-row', children: JSX.jsx('td', { className: 'female-earnings-expansion-cell', colSpan: 10, children: JSX.jsxs('div', { className: 'ac-panel female-earnings-details', children: [
          JSX.jsxs('p', { children: [JSX.jsx('strong', { children: 'Bank: ' }), `${row.bank?.legalName || '—'} · ${row.bank?.bankName || '—'} · account ${row.bank?.accountLast4 || '—'} · IFSC ${row.bank?.ifsc || '—'}`] }),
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
    ] }) })] }),
    !loading && visibleRows.length === 0 ? JSX.jsx('div', { className: 'ac-panel', children: JSX.jsx('p', { className: 'muted', children: 'No female users match this search and status.' }) }) : null,
    JSX.jsxs('div', { className: 'admin-row-actions', children: [
      JSX.jsx('button', { type: 'button', className: 'btn btn-soft', disabled: page <= 1 || loading, onClick: () => load(page - 1, search), children: 'Previous page' }),
      JSX.jsx('span', { className: 'ac-page-meta', children: `Page ${page} of ${lastPage}` }),
      JSX.jsx('button', { type: 'button', className: 'btn btn-soft', disabled: page >= lastPage || loading, onClick: () => load(page + 1, search), children: 'Next page' }),
    ] }),
  ] });
}

export { FemaleEarningsPage };
