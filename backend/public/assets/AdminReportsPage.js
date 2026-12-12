import { Pagination, StatusBadge, exportCsv } from './AdminTableControls.js';
import { withdrawalAdminApi, $ as loadModule, G as jsxModule, K as Link, Z as reactModule } from './index-ixoya-no-otp-20261125.js?v=20261211-chat-exact';

const React = loadModule(reactModule(), 1);
const jsx = jsxModule();
const statuses = ['new', 'investigating', 'escalated', 'resolved', 'dismissed'];
const defaults = { q: '', status: '', from: '', to: '', sort: 'newest', page: 1, perPage: 10 };

export function AdminReportsPage() {
  const [filters, setFilters] = React.useState(defaults);
  const [data, setData] = React.useState(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [revision, setRevision] = React.useState(0);
  const change = values => setFilters(current => ({ ...current, page: 1, ...values }));
  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const timer = setTimeout(() => {
      const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== ''));
      withdrawalAdminApi('/admin/reports?' + params).then(result => {
        if (active) setData(result);
      }).catch(problem => {
        if (active) setError(problem.message || 'Could not load reports.');
      }).finally(() => {
        if (active) setLoading(false);
      });
    }, 180);
    return () => { active = false; clearTimeout(timer); };
  }, [filters, revision]);

  const member = user => user ? jsx.jsx(Link, { to: '/admin/members/' + user.id, children: user.display_name || user.name }) : '—';
  return jsx.jsxs('section', { className: 'ix-withdrawals', children: [
    jsx.jsxs('div', { className: 'ix-table-toolbar', children: [
      jsx.jsx('input', { className: 'ix-control ix-search', type: 'search', placeholder: 'Search reason or ID', 'aria-label': 'Search reports',
        value: filters.q, maxLength: 100, onChange: event => change({ q: event.target.value }) }),
      jsx.jsx('select', { className: 'ix-control', value: filters.status, 'aria-label': 'Report status', onChange: event => change({ status: event.target.value }),
        children: [jsx.jsx('option', { value: '', children: 'All statuses' }), ...statuses.map(status => jsx.jsx('option', { value: status, children: status }, status))] }),
      ...['from', 'to'].map(key => jsx.jsxs('label', { className: 'ix-date-filter', children: [
        key === 'from' ? 'From' : 'To', jsx.jsx('input', { className: 'ix-control', type: 'date', value: filters[key], onChange: event => change({ [key]: event.target.value }) }),
      ] }, key)),
      jsx.jsx('button', { className: 'ix-button', onClick: () => change({ sort: filters.sort === 'newest' ? 'oldest' : 'newest' }),
        children: filters.sort === 'newest' ? 'Newest first' : 'Oldest first' }),
      jsx.jsx('button', { className: 'ix-button', disabled: loading, onClick: () => setRevision(value => value + 1), children: 'Refresh' }),
      jsx.jsx('button', { className: 'ix-button', disabled: loading || !data?.data.length,
        onClick: () => exportCsv('ixoya-reports-page.csv', ['ID', 'Reported member ID', 'Reason', 'Status', 'Received'],
          data.data.map(row => [row.id, row.reported_user_id, row.reason, row.status, row.created_at])),
        children: 'Export page' }),
      jsx.jsx(Link, { to: '/admin/child-safety', reloadDocument: true, className: 'ix-button ix-export', children: 'Child safety queue' }),
    ] }),
    error ? jsx.jsx('p', { role: 'alert', className: 'field-error', children: error }) : null,
    jsx.jsx('div', { className: 'admin-table-wrap ix-data-wrap', tabIndex: 0, 'aria-label': 'Member reports', children:
      jsx.jsxs('table', { className: 'admin-table ix-report-table', 'aria-busy': loading, children: [
        jsx.jsx('thead', { children: jsx.jsx('tr', { children: ['ID', 'Reported member', 'Reporter', 'Reason', 'Status', 'Received', 'Details'].map(label =>
          jsx.jsx('th', { scope: 'col', children: label }, label)) }) }),
        jsx.jsx('tbody', { children: loading || !data?.data.length
          ? jsx.jsx('tr', { children: jsx.jsx('td', { colSpan: 7, className: 'ix-table-empty', role: 'status',
            children: loading ? 'Loading reports…' : error ? 'Reports are unavailable.' : 'No reports match these filters.' }) })
          : data.data.map(row => jsx.jsxs('tr', { children: [
            jsx.jsx('td', { children: '#' + row.id }), jsx.jsx('td', { children: member(row.reported) }),
            jsx.jsx('td', { children: member(row.reporter) }), jsx.jsx('td', { children: row.reason?.replaceAll('_', ' ') }),
            jsx.jsx('td', { children: jsx.jsx(StatusBadge, { status: row.status }) }),
            jsx.jsx('td', { className: 'ix-date-cell', children: row.created_at ? new Date(row.created_at).toLocaleString('en-IN') : '—' }),
            jsx.jsx('td', { children: row.details ? jsx.jsxs('details', { children: [jsx.jsx('summary', { children: 'View details' }),
              jsx.jsx('p', { className: 'ix-report-note', children: row.details })] }) : '—' }),
          ] }, row.id)) }),
      ] }),
    }),
    data && !loading && !error ? jsx.jsx(Pagination, { total: data.total, page: data.current_page, lastPage: data.last_page, perPage: data.per_page,
      onChange: (page, perPage) => change({ page, perPage }) }) : null,
  ] });
}
