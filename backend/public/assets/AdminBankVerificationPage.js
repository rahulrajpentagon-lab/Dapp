import { $ as loadModule, G as jsxModule, K as Link, R as ApiError, Z as reactModule, a as Loading, i as Button, o as ErrorBox, withdrawalAdminApi as adminFetch } from "./index-ixoya-no-otp-20261125.js?v=20261212-bank-ref";

const React = loadModule(reactModule(), 1);
const jsx = jsxModule();

const STATUSES = [
  { key: 'needs_review', label: 'Needs review' },
  { key: 'pending', label: 'Pending' },
  { key: 'verified', label: 'Verified' },
  { key: 'invalid', label: 'Invalid' },
  { key: 'unverified', label: 'Unverified' },
  { key: 'all', label: 'All' },
];

function chipClass(status) {
  if (status === 'verified') return 'chip ok';
  if (status === 'pending' || status === 'needs_review') return 'chip warn';
  if (status === 'invalid') return 'chip danger';
  return 'chip muted';
}

export function AdminBankVerificationPage() {
  const [status, setStatus] = React.useState('needs_review');
  const [q, setQ] = React.useState('');
  const [items, setItems] = React.useState([]);
  const [counts, setCounts] = React.useState({});
  const [meta, setMeta] = React.useState({ page: 1, lastPage: 1 });
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [busyId, setBusyId] = React.useState(null);
  const [queuing, setQueuing] = React.useState(false);
  const [remarks, setRemarks] = React.useState({});

  const load = React.useCallback(async (page = 1) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        status: String(status || 'needs_review'),
        q: String(q || ''),
        page: String(page || 1),
        perPage: '25',
      });
      const data = await adminFetch('/admin/bank-verifications?' + params.toString());
      setItems(data.items || []);
      setCounts(data.counts || {});
      setMeta(data.meta || { page: 1, lastPage: 1 });
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not load bank verifications.');
    } finally {
      setLoading(false);
    }
  }, [status, q]);

  React.useEffect(() => { void load(1); }, [load]);

  const update = async (id, nextStatus) => {
    setBusyId(id);
    setError('');
    try {
      await adminFetch(`/admin/bank-verifications/${id}`, {
        method: 'PATCH',
        body: { status: nextStatus, remarks: remarks[id] || null },
      });
      await load(meta.page || 1);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const queueExisting = async () => {
    setQueuing(true);
    setError('');
    try {
      const data = await adminFetch('/admin/bank-verifications/queue-existing', { method: 'POST' });
      setStatus('needs_review');
      await load(1);
      if (data?.message) setError('');
      alert(data?.message || 'Queue refreshed.');
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not queue existing banks.');
    } finally {
      setQueuing(false);
    }
  };

  return jsx.jsxs('div', {
    className: 'page page-wide admin-page',
    children: [
      jsx.jsxs('div', { className: 'admin-page-head', children: [
        jsx.jsx('h1', { className: 'h2', children: 'Bank Verification' }),
        jsx.jsx('p', { className: 'help', children: 'Verify payout bank details here. Open Needs review, then Mark verified for each woman.' }),
      ] }),
      jsx.jsx(ErrorBox, { message: error }),
      jsx.jsxs('div', { className: 'admin-filter-row', children: [
        ...STATUSES.map((item) => jsx.jsx('button', {
          type: 'button',
          className: `btn btn-soft${status === item.key ? ' on' : ''}`,
          onClick: () => setStatus(item.key),
          children: `${item.label}${counts[item.key] != null ? ` (${counts[item.key]})` : ''}`,
        }, item.key)),
        jsx.jsx('input', {
          className: 'input',
          placeholder: 'Search name, account, IFSC…',
          value: q,
          onChange: (event) => setQ(event.target.value),
          style: { minWidth: 220 },
        }),
        jsx.jsx(Button, { variant: 'soft', onClick: () => void load(1), children: 'Search' }),
        jsx.jsx(Button, { variant: 'soft', loading: queuing, onClick: () => void queueExisting(), children: 'Queue existing banks' }),
      ] }),
      loading ? jsx.jsx(Loading, { label: 'Loading bank requests…' }) : null,
      !loading && !items.length ? jsx.jsx('p', { className: 'muted', children: 'No bank verification requests in this filter. Try “Needs review” or “Queue existing banks”.' }) : null,
      items.map((row) => jsx.jsxs('section', {
        className: 'ac-panel',
        style: { marginBottom: 12 },
        children: [
          jsx.jsxs('div', { className: 'admin-row-actions', style: { justifyContent: 'space-between' }, children: [
            jsx.jsxs('div', { children: [
              jsx.jsx(Link, { to: `/admin/members/${row.id}?tab=earnings`, children: jsx.jsx('strong', { children: row.name || `Member #${row.id}` }) }),
              jsx.jsx('div', { className: 'help', children: row.email }),
              jsx.jsx('span', { className: chipClass(row.status), children: row.status }),
            ] }),
            jsx.jsx('div', { className: 'help', children: row.submittedAt ? new Date(row.submittedAt).toLocaleString() : '—' }),
          ] }),
          jsx.jsxs('div', { className: 'admin-detail-grid', style: { marginTop: 12 }, children: [
            ['Legal name', row.legalName],
            ['Bank', row.bankName],
            ['Account', row.accountNumber],
            ['IFSC', row.ifsc],
            ['Remarks', row.remarks],
          ].map(([label, value]) => jsx.jsxs('div', {
            className: 'admin-detail-cell',
            children: [jsx.jsx('span', { children: label }), jsx.jsx('strong', { children: value || '—' })],
          }, label)) }),
          jsx.jsx('textarea', {
            className: 'input',
            rows: 2,
            placeholder: 'Admin remarks / rejection reason',
            value: remarks[row.id] ?? row.remarks ?? '',
            onChange: (event) => setRemarks((prev) => ({ ...prev, [row.id]: event.target.value })),
            style: { marginTop: 10 },
          }),
          jsx.jsxs('div', { className: 'admin-filter-row', style: { marginTop: 10 }, children: [
            jsx.jsx(Button, { loading: busyId === row.id, onClick: () => void update(row.id, 'verified'), children: 'Mark verified' }),
            jsx.jsx(Button, { variant: 'danger', loading: busyId === row.id, onClick: () => void update(row.id, 'invalid'), children: 'Invalid details' }),
            jsx.jsx(Button, { variant: 'ghost', loading: busyId === row.id, onClick: () => void update(row.id, 'pending'), children: 'Pending' }),
            jsx.jsx(Button, { variant: 'soft', loading: busyId === row.id, onClick: () => void update(row.id, 'unverified'), children: 'Unverified' }),
          ] }),
        ],
      }, row.id)),
      meta.lastPage > 1 ? jsx.jsxs('div', { className: 'admin-filter-row', children: [
        jsx.jsx(Button, { variant: 'soft', disabled: (meta.page || 1) <= 1, onClick: () => void load((meta.page || 1) - 1), children: 'Prev' }),
        jsx.jsx('span', { className: 'help', children: `Page ${meta.page} / ${meta.lastPage}` }),
        jsx.jsx(Button, { variant: 'soft', disabled: (meta.page || 1) >= meta.lastPage, onClick: () => void load((meta.page || 1) + 1), children: 'Next' }),
      ] }) : null,
    ],
  });
}
