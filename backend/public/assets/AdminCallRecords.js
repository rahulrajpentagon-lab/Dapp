import { withdrawalAdminApi, $ as loadModule, G as jsxModule, Z as reactModule, K as Link } from './index-ixoya-no-otp-20261125.js?v=20261211-chat-exact';
import { exportCsv } from './AdminTableControls.js';

const React = loadModule(reactModule(), 1);
const jsx = jsxModule();
const initial = { from: '', to: '', kind: '', status: '', session: '' };
const statuses = ['started', 'connected', 'ended', 'missed'];
const columns = ['Call ID', 'Started', 'Caller', 'Callee', 'Type', 'Status', 'Seconds', 'Billed seconds', 'Session coins', 'Ledger coins', 'Difference'];

export function AdminCallRecords() {
  const [draft, setDraft] = React.useState(initial);
  const [filters, setFilters] = React.useState({ ...initial, page: 1 });
  const [data, setData] = React.useState(null);
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(true);
  React.useEffect(() => {
    let current = true;
    setBusy(true);
    setError('');
    const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== ''));
    withdrawalAdminApi('/admin/call-usage/records?' + query).then(result => {
      if (current) setData(result);
    }).catch(cause => { if (current) setError(cause.message); })
      .finally(() => { if (current) setBusy(false); });
    return () => { current = false; };
  }, [filters]);
  const rows = data?.data ?? [];
  const values = row => [row.id, row.startedAt, row.callerId, row.calleeId, row.kind, row.status, row.durationSeconds, row.billedSeconds, row.sessionCoins, row.ledgerCoins, row.differenceCoins];
  function field(name, label, options) {
    const props = { value: draft[name], onChange: event => setDraft({ ...draft, [name]: event.target.value }) };
    return jsx.jsxs('label', { children: [
      label,
      options ? jsx.jsxs('select', { ...props, children: [
        jsx.jsx('option', { value: '', children: 'All' }),
        ...options.map(option => jsx.jsx('option', { value: option, children: option }, option)),
      ] }) : jsx.jsx('input', { ...props, type: name === 'session' ? 'number' : 'date', min: name === 'session' ? 1 : undefined }),
    ] });
  }
  return jsx.jsxs('section', { className: 'ix-business-section', children: [
    jsx.jsx('h2', { children: 'Call billing records' }),
    jsx.jsx('p', { className: 'help', children: 'Compare session counters with posted wallet debits. Dates are UTC.' }),
    jsx.jsxs('form', { className: 'ix-business-form', onSubmit: event => {
      event.preventDefault(); setFilters({ ...draft, page: 1 });
    }, children: [
      field('session', 'Call ID'), field('from', 'From'), field('to', 'Through'), field('kind', 'Type', ['audio', 'video']),
      field('status', 'Status', statuses),
      jsx.jsx('button', { className: 'ix-button', disabled: busy, children: 'Apply filters' }),
    ] }),
    error ? jsx.jsx('p', { role: 'alert', children: error }) : null,
    busy ? jsx.jsx('p', { role: 'status', children: 'Loading call records…' }) : null,
    !busy && !error && !rows.length ? jsx.jsx('p', { children: 'No calls match these filters.' }) : null,
    rows.length ? jsx.jsx('div', { className: 'ix-business-table', children: jsx.jsxs('table', { children: [
      jsx.jsx('thead', { children: jsx.jsx('tr', { children: columns.map(label => jsx.jsx('th', { scope: 'col', children: label }, label)) }) }),
      jsx.jsx('tbody', { children: rows.map(row => jsx.jsx('tr', { children: values(row).map((value, index) =>
        jsx.jsx('td', { children: (index === 2 || index === 3) && value
          ? jsx.jsx(Link, { to: '/admin/members/' + value, children: '#' + value })
          : index === 1 && value ? new Date(value).toISOString().slice(0, 16).replace('T', ' ') : value }, index)) }, row.id)) }),
    ] }) }) : null,
    data && rows.length ? jsx.jsxs('div', { className: 'ix-business-form', children: [
      jsx.jsx('button', { className: 'ix-button', disabled: busy || data.current_page <= 1, onClick: () => setFilters({ ...filters, page: data.current_page - 1 }), children: 'Previous' }),
      jsx.jsx('button', { className: 'ix-button', disabled: busy || data.current_page >= data.last_page, onClick: () => setFilters({ ...filters, page: data.current_page + 1 }), children: 'Next' }),
      jsx.jsx('span', { children: 'Page ' + data.current_page + ' of ' + data.last_page }),
      jsx.jsx('button', { className: 'ix-button', onClick: () => exportCsv('ixoya-call-billing-page-' + data.current_page + '.csv', columns, rows.map(values)), children: 'Export this page' }),
    ] }) : null,
  ] });
}
