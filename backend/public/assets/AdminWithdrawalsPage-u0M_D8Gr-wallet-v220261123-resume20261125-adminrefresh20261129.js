import { WithdrawalVideoReview, MemberPayoutReview } from './AdminPayoutVerificationReview.js';
import { MetricCards, Pagination, StatusBadge, exportCsv, rupees } from './AdminTableControls.js';
import {
  withdrawalAdminApi, $ as loadModule, G as jsxModule, K as Link, Z as reactModule, w as fetchStats, X as useSearchParams,
} from './index-ixoya-no-otp-20261125.js?v=20261211-chat-exact';

const React = loadModule(reactModule(), 1);
const jsx = jsxModule();
const statuses = ['all', 'pending', 'approved', 'paid', 'rejected', 'processing', 'failed', 'cancelled'];
const defaultFilters = { status: 'all', search: '', from: '', to: '', sort: 'requested', direction: 'desc', page: 1, perPage: 10 };
const labels = { approved: 'Approve', rejected: 'Reject', paid: 'Mark paid', pending: 'Reopen' };
const date = value => value ? new Date(value).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '—';
const masked = account => account ? '•••• ' + String(account).slice(-4) : '—';
const bankFor = row => Object.fromEntries(['bankName', 'legalName', 'accountNumber', 'ifsc'].map(field =>
  [field, row.bank?.[field] || row.user?.[field]]));
const requestPage = filters => withdrawalAdminApi('/admin/withdrawals?' + new URLSearchParams(
  Object.entries(filters).filter(([, value]) => value !== ''),
));

function WithdrawalSettings() {
  const [minimum, setMinimum] = React.useState('');
  const [previewVisibility, setPreviewVisibility] = React.useState('');
  const [videoVerificationEnabled, setVideoVerificationEnabled] = React.useState(true);
  const [notice, setNotice] = React.useState('');
  const [busy, setBusy] = React.useState(true);
  const load = React.useCallback(async () => {
    setBusy(true);
    setNotice('');
    try {
      const settings = await withdrawalAdminApi('/admin/withdrawal-settings');
      setMinimum(String(settings.minWithdrawInr));
      setPreviewVisibility(String(settings.cameraPreviewVisibility ?? 0));
      setVideoVerificationEnabled(settings.payoutVideoVerificationEnabled !== false);
    }
    catch (error) { setNotice(error.message); }
    finally { setBusy(false); }
  }, []);
  React.useEffect(() => { void load(); }, [load]);
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setNotice('');
    try {
      const result = await withdrawalAdminApi('/admin/withdrawal-settings', {
        method: 'PUT',
        body: {
          minWithdrawInr: minimum,
          cameraPreviewVisibility: Number(previewVisibility),
          payoutVideoVerificationEnabled: videoVerificationEnabled,
        },
      });
      setMinimum(String(result.minWithdrawInr));
      setPreviewVisibility(String(result.cameraPreviewVisibility));
      setVideoVerificationEnabled(result.payoutVideoVerificationEnabled !== false);
      setNotice('Withdrawal settings saved.');
    } catch (error) { setNotice(error.message); }
    finally { setBusy(false); }
  }
  return jsx.jsxs('form', { className: 'ix-minimum', onSubmit: save, children: [
    jsx.jsxs('label', { children: ['Minimum withdrawal (INR)', jsx.jsx('input', {
      className: 'ix-control', type: 'number', step: '.01', min: 1, max: 1000000, required: true, value: minimum, disabled: busy,
      onChange: event => setMinimum(event.target.value),
    })] }),
    jsx.jsxs('label', { children: ['Camera Preview Visibility (%)', jsx.jsx('input', {
      className: 'ix-control', type: 'number', step: 1, min: 0, max: 100, required: true,
      value: previewVisibility, disabled: busy, onChange: event => setPreviewVisibility(event.target.value),
      'aria-describedby': 'camera-preview-visibility-help',
    }), jsx.jsx('small', { id: 'camera-preview-visibility-help', children: '0% hides the preview, 50% dims it, and 100% shows it fully.' })] }),
    jsx.jsxs('label', { children: ['Gender verification video for withdrawals', jsx.jsxs('select', {
      className: 'ix-control', disabled: busy, value: videoVerificationEnabled ? 'enabled' : 'disabled',
      onChange: event => setVideoVerificationEnabled(event.target.value === 'enabled'),
      children: [
        jsx.jsx('option', { value: 'enabled', children: 'Enabled' }),
        jsx.jsx('option', { value: 'disabled', children: 'Disabled' }),
      ],
    })] }),
    jsx.jsx('button', { type: 'submit', className: 'ix-button ix-primary', disabled: busy || !minimum || previewVisibility === '', children: 'Save settings' }),
    notice ? jsx.jsx('small', { role: 'status', children: notice }) : null,
  ] });
}

function WithdrawalDetails({ row, onClose, onUpdate, busy }) {
  const dialog = React.useRef(null);
  const [showBank, setShowBank] = React.useState(false);
  React.useEffect(() => { dialog.current?.showModal(); }, []);
  const bank = bankFor(row);
  return jsx.jsxs('dialog', { ref: dialog, className: 'ix-admin-dialog', onClose, 'aria-label': 'Withdrawal details', children: [
    jsx.jsxs('header', { children: [
      jsx.jsx('h2', { children: 'Withdrawal #' + row.id }),
      jsx.jsx('button', { className: 'ix-button', onClick: onClose, children: 'Close' }),
    ] }),
    jsx.jsx('dl', { children: [
      ['Member', row.user?.name], ['Amount', rupees(row.amount)], ['Status', row.status], ['Bank', bank.bankName],
      ['Account holder', bank.legalName], ['Account', showBank ? bank.accountNumber : masked(bank.accountNumber)], ['IFSC', bank.ifsc],
      ['Requested', date(row.requestedAt)], ['Approved', date(row.approvedAt)], ['Paid', date(row.paidAt)], ['Reference', row.utr],
      ['Member note', row.note], ['Admin note', row.adminNote], ['Gateway status', row.gatewayStatus], ['Failure reason', row.failureReason],
    ].map(([key, value]) => jsx.jsxs('div', { children: [jsx.jsx('dt', { children: key }), jsx.jsx('dd', { children: value || '—' })] }, key)) }),
    bank.accountNumber ? jsx.jsx('button', { className: 'ix-button', onClick: () => setShowBank(value => !value), children: showBank ? 'Hide account number' : 'Reveal account number' }) : null,
    row.status === 'pending' && !row.verification && row.gateway !== 'razorpayx'
      ? jsx.jsx('button', { className: 'ix-button', disabled: busy, onClick: () => void onUpdate(row, 'paid'), children: 'Mark paid' }) : null,
    row.payoutVerified && row.user && !['pending', 'approved'].includes(row.status)
      ? jsx.jsx(MemberPayoutReview, { memberId: row.user.id, label: 'Verification options' }) : null,
  ] });
}

function RowActions({ row, busy, onUpdate, onDetails }) {
  const actions = [];
  if (row.gateway !== 'razorpayx' && row.status !== 'processing') {
    if (row.status === 'pending') {
      actions.push('approved', 'rejected');
    } else if (row.status === 'approved') {
      actions.push('paid', 'rejected');
    } else if (!row.verification) {
      actions.push('pending');
    }
  }
  return jsx.jsxs('div', { className: 'ix-row-actions', children: [
    ...actions.map(action => jsx.jsx('button', {
      className: 'ix-button ' + (action === 'rejected' ? 'ix-danger' : action === 'pending' ? '' : 'ix-primary'),
      disabled: busy, onClick: () => void onUpdate(row, action), children: labels[action],
    }, action)),
    jsx.jsx('button', { className: 'ix-button', onClick: () => onDetails(row), children: 'Details' }),
  ] });
}

export function AdminWithdrawalsPage() {
  const [params] = useSearchParams();
  const [filters, setFilters] = React.useState(() => ({ ...defaultFilters, status: statuses.includes(params.get('status')) ? params.get('status') : 'all' }));
  const [search, setSearch] = React.useState('');
  const [data, setData] = React.useState(null);
  const [stats, setStats] = React.useState(null);
  const [notice, setNotice] = React.useState('');
  const [error, setError] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [revision, setRevision] = React.useState(0);
  const [pending, setPending] = React.useState(null);
  const [exporting, setExporting] = React.useState(false);
  const [details, setDetails] = React.useState(null);
  const change = (values, reset = true) => setFilters(current => ({ ...current, ...(reset ? { page: 1 } : {}), ...values }));
  const reload = () => setRevision(value => value + 1);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      const value = search.trim();
      setFilters(current => current.search === value ? current : { ...current, search: value, page: 1 });
    }, 280);
    return () => window.clearTimeout(timer);
  }, [search]);
  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    requestPage(filters).then(result => {
      if (!active) return;
      if (result.page > result.lastPage) { setFilters(current => ({ ...current, page: result.lastPage })); return; }
      setData(result);
    }).catch(problem => { if (active) setError(problem.message || 'Could not load withdrawals.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filters, revision]);
  React.useEffect(() => {
    let active = true;
    fetchStats({ force: true }).then(value => { if (active) setStats(value); }).catch(() => {});
    return () => { active = false; };
  }, [revision]);

  async function update(row, status) {
    if (pending || !window.confirm(labels[status] + ' withdrawal #' + row.id + ' for ' + rupees(row.amount) + '?' +
      (status === 'paid' ? ' Confirm that the bank transfer has already been completed.' : ''))) return;
    setPending(row.id);
    setError('');
    setNotice('');
    try {
      await withdrawalAdminApi('/admin/withdrawals/' + row.id, {
        method: 'PATCH', body: { status, ...(status !== 'pending' ? { adminNote: labels[status] + ' by admin' } : {}) },
      });
      setNotice('Withdrawal #' + row.id + ' updated.');
      setDetails(null);
      reload();
    } catch (problem) { setError(problem.message || 'Could not update the withdrawal.'); }
    finally { setPending(null); }
  }

  async function download() {
    setExporting(true);
    setError('');
    try {
      const batch = await requestPage({ ...filters, page: 1, perPage: 100 });
      const rows = [...batch.withdrawals];
      for (let page = 2; page <= batch.lastPage; page += 1) {
        const result = await requestPage({ ...filters, page, perPage: 100 });
        rows.push(...result.withdrawals);
      }
      exportCsv('ixoya-withdrawals.csv',
        ['ID', 'Member', 'Email', 'Phone', 'Amount (INR)', 'Bank', 'Account (masked)', 'IFSC', 'Status', 'Requested', 'Approved', 'Paid'],
        rows.map(row => {
          const bank = bankFor(row);
          return [row.id, row.user?.name, row.user?.email, row.user?.phone, row.amount, bank.bankName,
            masked(bank.accountNumber), bank.ifsc, row.status, row.requestedAt, row.approvedAt, row.paidAt];
        }));
      setNotice('Withdrawal export ready.');
    } catch (problem) { setError(problem.message || 'Could not export withdrawals.'); }
    finally { setExporting(false); }
  }
  const sort = key => change({ sort: key, direction: filters.sort === key && filters.direction === 'desc' ? 'asc' : 'desc' });
  const sortable = (label, key) => jsx.jsx('th', {
    scope: 'col',
    'aria-sort': filters.sort === key ? (filters.direction === 'asc' ? 'ascending' : 'descending') : 'none',
    children: jsx.jsx('button', { onClick: () => sort(key), children: label + (filters.sort === key ? (filters.direction === 'asc' ? ' ↑' : ' ↓') : '') }),
  });
  const groups = data?.statusTotals;
  const count = status => groups ? Number(groups[status]?.count || 0).toLocaleString('en-IN') : null;
  const amount = status => groups ? rupees(groups[status]?.amount ?? 0) : null;

  return jsx.jsxs('div', { className: 'ix-withdrawals', children: [
    jsx.jsx(WithdrawalSettings, {}),
    jsx.jsx(MetricCards, { items: [
      { label: 'Pending requests', value: count('pending'), detail: amount('pending'), tone: 'amber', icon: '◷' },
      { label: 'Approved requests', value: count('approved'), detail: amount('approved'), tone: 'mint', icon: '✓' },
      { label: 'Paid out', value: amount('paid'), detail: groups ? count('paid') + ' paid' : null, tone: 'blue', icon: '↗' },
      { label: 'Female earnings', value: rupees(stats?.womanPayoutInr), tone: 'violet', icon: '₹' },
      { label: 'Admin commission', value: rupees(stats?.adminCommissionInr), tone: 'pink', icon: '₹' },
      { label: 'Rejected', value: count('rejected'), tone: 'rose', icon: '×' },
    ] }),
    jsx.jsxs('div', { className: 'ix-table-toolbar', 'aria-label': 'Withdrawal filters', children: [
      jsx.jsx('input', { className: 'ix-control ix-search', type: 'search', 'aria-label': 'Search withdrawals',
        placeholder: 'Search name, email, phone or ID', value: search, onChange: event => setSearch(event.target.value) }),
      jsx.jsx('select', { className: 'ix-control', 'aria-label': 'Withdrawal status', value: filters.status,
        onChange: event => change({ status: event.target.value }),
        children: statuses.map(status => jsx.jsx('option', { value: status, children: status === 'all' ? 'All statuses' : status[0].toUpperCase() + status.slice(1) }, status)) }),
      ...['from', 'to'].map(key => jsx.jsxs('label', { className: 'ix-date-filter', children: [
        key === 'from' ? 'From' : 'To', jsx.jsx('input', { className: 'ix-control', type: 'date', value: filters[key],
          min: key === 'to' ? filters.from || undefined : undefined, max: key === 'from' ? filters.to || undefined : undefined,
          onChange: event => change({ [key]: event.target.value }) }),
      ] }, key)),
      jsx.jsx('button', { className: 'ix-button', onClick: reload, disabled: loading, children: 'Refresh' }),
      jsx.jsx('button', { className: 'ix-button ix-export', onClick: () => void download(), disabled: exporting || loading || !data?.total, children: exporting ? 'Exporting…' : 'Export CSV' }),
    ] }),
    error ? jsx.jsx('p', { className: 'field-error', role: 'alert', children: error }) : null,
    notice ? jsx.jsx('p', { className: 'admin-ok', role: 'status', children: notice }) : null,
    jsx.jsx('div', { className: 'admin-table-wrap ix-data-wrap', tabIndex: 0, 'aria-label': 'Withdrawal requests', children:
      jsx.jsxs('table', { className: 'admin-table ix-data-table', 'aria-busy': loading, children: [
        jsx.jsx('thead', { children: jsx.jsxs('tr', { children: [
          sortable('ID', 'id'), jsx.jsx('th', { scope: 'col', children: 'Member' }), sortable('Amount', 'amount'),
          ...['Bank / payment', 'Verification', 'Status'].map(label => jsx.jsx('th', { scope: 'col', children: label }, label)),
          sortable('Requested', 'requested'),
          ...['Approved', 'Paid', 'Actions'].map(label => jsx.jsx('th', { scope: 'col', children: label }, label)),
        ] }) }),
        jsx.jsx('tbody', { children: loading || !data?.withdrawals.length
          ? jsx.jsx('tr', { children: jsx.jsx('td', { colSpan: 10, className: 'ix-table-empty', role: 'status',
            children: loading ? 'Loading withdrawals…' : error ? 'Withdrawal data is unavailable.' : 'No withdrawals match these filters.' }) })
          : data.withdrawals.map(row => {
            const bank = bankFor(row);
            const user = row.user;
            return jsx.jsxs('tr', { children: [
              jsx.jsx('td', { children: '#' + row.id }),
              jsx.jsx('td', { children: user ? jsx.jsxs('div', { className: 'ix-table-member', children: [
                user.photo ? jsx.jsx('img', { className: 'ix-table-avatar', alt: '', loading: 'lazy', src: user.photo })
                  : jsx.jsx('span', { className: 'ix-table-avatar', 'aria-hidden': true, children: user.name?.[0] || '?' }),
                jsx.jsxs('div', { children: [
                  jsx.jsx(Link, { to: '/admin/members/' + user.id, children: user.name }),
                  jsx.jsx('small', { children: user.email }),
                  jsx.jsx('small', { children: user.phone }),
                ] }),
              ] }) : 'Unknown member' }),
              jsx.jsx('td', { children: jsx.jsx('strong', { children: rupees(row.amount) }) }),
              jsx.jsxs('td', { className: 'ix-bank-cell', children: [
                jsx.jsx('strong', { children: bank.bankName || '—' }),
                jsx.jsx('small', { children: masked(bank.accountNumber) }),
                bank.ifsc ? jsx.jsx('small', { children: 'IFSC ' + bank.ifsc }) : null,
              ] }),
              jsx.jsx('td', { children: row.verification?.url ? jsx.jsx(WithdrawalVideoReview, { verification: row.verification }) : '—' }),
              jsx.jsx('td', { children: jsx.jsx(StatusBadge, { status: row.status }) }),
              ...['requestedAt', 'approvedAt', 'paidAt'].map(key => jsx.jsx('td', { className: 'ix-date-cell', children: date(row[key]) }, key)),
              jsx.jsx('td', { children: jsx.jsx(RowActions, { row, busy: pending !== null, onUpdate: update, onDetails: setDetails }) }),
            ] }, row.id);
          }) }),
      ] }),
    }),
    data ? jsx.jsx(Pagination, { page: data.page, lastPage: data.lastPage, total: data.total, perPage: filters.perPage, disabled: loading,
      onChange: (page, perPage) => change({ page, perPage }, false) }) : null,
    details ? jsx.jsx(WithdrawalDetails, { row: details, onClose: () => setDetails(null), onUpdate: update, busy: pending !== null }) : null,
  ] });
}

