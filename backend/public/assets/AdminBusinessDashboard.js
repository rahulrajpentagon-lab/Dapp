import { withdrawalAdminApi, $ as loadModule, G as jsxModule, Z as reactModule, K as Link } from './index-ixoya-no-otp-20261125.js?v=20261211-chat-exact';
import { exportCsv, rupees } from './AdminTableControls.js';

const React = loadModule(reactModule(), 1);
const jsx = jsxModule();
const initialRange = { from: '', to: '', page: 1 };
function linkable(to, className, children, key) {
  if (to?.startsWith('#')) return jsx.jsxs('a', { href: to, className, children }, key);
  if (to) return jsx.jsxs(Link, { to, className, children }, key);
  return jsx.jsxs('div', { className, children }, key);
}

function pctChange(today, yesterday) {
  if (!(yesterday > 0)) return today > 0 ? '+100%' : '0%';
  const value = ((today - yesterday) / yesterday) * 100;
  const rounded = Math.round(value);
  return (rounded > 0 ? '+' : '') + rounded + '%';
}

function statusPill(status) {
  return jsx.jsx('span', { className: 'ixd-pill', 'data-status': String(status || '').toLowerCase(), children: status });
}

function KpiStrip({ items }) {
  return jsx.jsx('div', { className: 'ixd-kpi-strip', children: items.map(item => linkable(
    item.to,
    'ixd-kpi tone-' + item.tone,
    [
      jsx.jsx('span', { className: 'ixd-kpi-icon', 'aria-hidden': true, children: item.icon }),
      jsx.jsxs('div', { children: [
        jsx.jsx('span', { children: item.label }),
        jsx.jsxs('strong', { children: [
          item.value,
          item.delta ? jsx.jsx('em', { className: item.delta.startsWith('-') ? 'down' : 'up', children: item.delta }) : null,
        ] }),
      ] }),
    ],
    item.label,
  )) });
}

function ActionCenter({ items }) {
  return jsx.jsxs('section', { id: 'attention', className: 'ixd-panel ixd-action', children: [
    jsx.jsx('h2', { children: 'Action Center' }),
    jsx.jsx('ul', { children: items.map(([label, value, to]) => jsx.jsx('li', {
      children: linkable(to, 'ixd-action-row' + (Number(value) > 0 ? ' is-hot' : ''), [
        jsx.jsx('span', { children: label }),
        jsx.jsx('strong', { children: Number(value).toLocaleString('en-IN') }),
      ], label),
    }, label)) }),
  ] });
}

function MiniStats({ title, items, id }) {
  return jsx.jsxs('section', { id, className: 'ixd-panel', children: [
    jsx.jsx('h2', { children: title }),
    jsx.jsx('div', { className: 'ixd-mini-grid', children: items.map(item => linkable(
      item.to,
      'ixd-mini',
      [
        item.icon ? jsx.jsx('span', { className: 'ixd-mini-icon', 'aria-hidden': true, children: item.icon }) : null,
        jsx.jsxs('div', { children: [
          jsx.jsx('span', { children: item.label }),
          jsx.jsx('strong', { children: item.value }),
        ] }),
      ],
      item.label,
    )) }),
  ] });
}

function MemberGrid({ items }) {
  return jsx.jsxs('section', { id: 'members', className: 'ixd-panel', children: [
    jsx.jsx('h2', { children: 'Members and Today’s Activity' }),
    jsx.jsx('div', { className: 'ixd-member-grid', children: items.map(item => linkable(
      item.to,
      'ixd-member',
      [
        jsx.jsx('span', { className: 'ixd-member-icon', 'aria-hidden': true, children: item.icon }),
        jsx.jsxs('div', { children: [
          jsx.jsx('strong', { children: item.value }),
          jsx.jsx('span', { children: item.label }),
        ] }),
      ],
      item.label,
    )) }),
  ] });
}

function TrendBars({ days }) {
  const list = Array.isArray(days) ? days : [];
  const maximum = Math.max(1, ...list.flatMap(day => [day.collectionsInr, day.expensesInr]));
  return jsx.jsxs('section', { className: 'ixd-panel', children: [
    jsx.jsx('h2', { children: 'Collections and Recorded Expenses' }),
    jsx.jsx('div', { className: 'ixd-bars', children: list.map(day => jsx.jsxs('div', { className: 'ixd-bar-row', children: [
      jsx.jsx('time', { dateTime: day.date, children: day.date.slice(5) }),
      jsx.jsxs('div', { className: 'ixd-bar-tracks', children: [
        jsx.jsx('span', { className: 'ixd-bar collections', style: { width: (day.collectionsInr / maximum * 100) + '%' }, title: rupees(day.collectionsInr) }),
        jsx.jsx('span', { className: 'ixd-bar expenses', style: { width: (day.expensesInr / maximum * 100) + '%' }, title: rupees(day.expensesInr) }),
      ] }),
      jsx.jsx('strong', { children: rupees(day.collectionsInr) }),
    ] }, day.date)) }),
    jsx.jsxs('div', { className: 'ixd-legend', children: [
      jsx.jsx('span', { children: 'Collections' }),
      jsx.jsx('span', { children: 'Expenses' }),
    ] }),
  ] });
}

function IncomeChart({ days }) {
  const width = 640;
  const height = 180;
  const pad = 16;
  const list = Array.isArray(days) ? days : [];
  const values = list.map(day => Number(day.collectionsInr) || 0);
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  const points = values.map((value, index) => {
    const x = pad + index * step;
    const y = height - pad - (value / max) * (height - pad * 2);
    return [x, y];
  });
  const line = points.map(([x, y], index) => (index ? 'L' : 'M') + x + ' ' + y).join(' ');
  const area = line
    + (points.length ? ' L' + points[points.length - 1][0] + ' ' + (height - pad) + ' L' + points[0][0] + ' ' + (height - pad) + ' Z' : '');
  return jsx.jsxs('section', { className: 'ixd-panel ixd-chart', children: [
    jsx.jsx('h2', { children: 'Income Overview' }),
    jsx.jsxs('svg', { viewBox: '0 0 ' + width + ' ' + height, className: 'ixd-income-svg', role: 'img', 'aria-label': 'Collections trend', children: [
      jsx.jsx('defs', { children: jsx.jsxs('linearGradient', { id: 'ixdIncomeFill', x1: '0', y1: '0', x2: '0', y2: '1', children: [
        jsx.jsx('stop', { offset: '0%', 'stop-color': '#ff4d9a', 'stop-opacity': '0.45' }),
        jsx.jsx('stop', { offset: '100%', 'stop-color': '#ff4d9a', 'stop-opacity': '0' }),
      ] }) }),
      jsx.jsx('path', { d: area, fill: 'url(#ixdIncomeFill)' }),
      jsx.jsx('path', { d: line, fill: 'none', stroke: '#ff6fb0', 'stroke-width': '3', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
      ...points.map(([x, y], index) => jsx.jsx('circle', { cx: x, cy: y, r: 3.5, fill: '#fff', stroke: '#ff6fb0', 'stroke-width': 2 }, list[index]?.date || index)),
    ] }),
    jsx.jsx('div', { className: 'ixd-chart-labels', children: list.map(day => jsx.jsx('span', { children: day.date.slice(5) }, day.date)) }),
  ] });
}

function UserDonut({ women, men }) {
  const total = Math.max(0, Number(women) + Number(men));
  const femalePct = total ? (women / total) * 100 : 0;
  const malePct = total ? (men / total) * 100 : 0;
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const femaleLen = circumference * (femalePct / 100);
  const maleLen = circumference * (malePct / 100);
  return jsx.jsxs('section', { className: 'ixd-panel ixd-donut-panel', children: [
    jsx.jsx('h2', { children: 'User Distribution' }),
    jsx.jsxs('div', { className: 'ixd-donut-wrap', children: [
      jsx.jsxs('svg', { viewBox: '0 0 140 140', className: 'ixd-donut', role: 'img', 'aria-label': 'Women and men distribution', children: [
        jsx.jsx('circle', { cx: 70, cy: 70, r: radius, fill: 'none', stroke: '#2a2438', 'stroke-width': 16 }),
        jsx.jsx('circle', {
          cx: 70, cy: 70, r: radius, fill: 'none', stroke: '#ff4d9a', 'stroke-width': 16,
          'stroke-dasharray': femaleLen + ' ' + (circumference - femaleLen),
          'stroke-dashoffset': circumference * 0.25,
          'stroke-linecap': 'butt',
        }),
        jsx.jsx('circle', {
          cx: 70, cy: 70, r: radius, fill: 'none', stroke: '#3fd0ff', 'stroke-width': 16,
          'stroke-dasharray': maleLen + ' ' + (circumference - maleLen),
          'stroke-dashoffset': circumference * 0.25 - femaleLen,
          'stroke-linecap': 'butt',
        }),
        jsx.jsx('text', { x: 70, y: 66, 'text-anchor': 'middle', className: 'ixd-donut-total', children: total.toLocaleString('en-IN') }),
        jsx.jsx('text', { x: 70, y: 84, 'text-anchor': 'middle', className: 'ixd-donut-caption', children: 'Total users' }),
      ] }),
      jsx.jsxs('ul', { className: 'ixd-donut-legend', children: [
        jsx.jsxs('li', { children: [jsx.jsx('i', { className: 'female' }), ' Female ', jsx.jsx('strong', { children: femalePct.toFixed(1) + '%' })] }),
        jsx.jsxs('li', { children: [jsx.jsx('i', { className: 'male' }), ' Male ', jsx.jsx('strong', { children: malePct.toFixed(1) + '%' })] }),
      ] }),
    ] }),
  ] });
}

function DataCard({ title, headers, rows, empty, id }) {
  return jsx.jsxs('section', { id, className: 'ixd-panel ixd-table-card', children: [
    jsx.jsx('h2', { children: title }),
    rows.length ? jsx.jsx('div', { className: 'ixd-table-wrap', children: jsx.jsxs('table', { children: [
      jsx.jsx('thead', { children: jsx.jsx('tr', { children: headers.map(label => jsx.jsx('th', { scope: 'col', children: label }, label)) }) }),
      jsx.jsx('tbody', { children: rows.map(([rowId, ...cells]) => jsx.jsx('tr', {
        children: cells.map((value, index) => jsx.jsx('td', { children: value }, index)),
      }, rowId)) }),
    ] }) }) : jsx.jsxs('div', { className: 'ixd-empty', children: [
      jsx.jsx('span', { 'aria-hidden': true, children: '📭' }),
      jsx.jsx('p', { children: empty }),
    ] }),
  ] });
}

function ReceiptButton({ id }) {
  const [error, setError] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  async function download() {
    setLoading(true);
    setError('');
    try {
      const blob = await withdrawalAdminApi('/admin/business/expenses/' + id + '/receipt', { responseType: 'blob' });
      const extension = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg' }[blob.type] ?? 'bin';
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'ixoya-expense-' + id + '.' + extension;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setLoading(false);
    }
  }
  return jsx.jsxs(React.Fragment, { children: [
    jsx.jsx('button', { type: 'button', className: 'ix-button', onClick: download, disabled: loading, children: loading ? '…' : 'Receipt' }),
    error ? jsx.jsx('small', { role: 'alert', children: error }) : null,
  ] });
}

export function AdminBusinessDashboard() {
  const [range, setRange] = React.useState(initialRange);
  const [draft, setDraft] = React.useState({ from: '', to: '' });
  const [data, setData] = React.useState(null);
  const [error, setError] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [revision, refresh] = React.useReducer(value => value + 1, 0);

  React.useEffect(() => {
    let current = true;
    const query = new URLSearchParams({ page: String(range.page) });
    if (range.from && range.to) {
      query.set('from', range.from);
      query.set('to', range.to);
    }
    setLoading(true);
    setError('');
    withdrawalAdminApi('/admin/business?' + query).then(result => {
      if (!current) return;
      setData(result);
      setDraft({ from: result.expenses.from, to: result.expenses.to });
    }).catch(cause => {
      if (current) setError(cause.message);
    }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [range, revision]);

  if (!data) return jsx.jsxs('div', { className: 'page admin-page', children: [
    jsx.jsx('h1', { children: 'Business overview' }),
    jsx.jsx('p', { role: error ? 'alert' : 'status', children: error || 'Loading dashboard…' }),
    error ? jsx.jsx('button', { className: 'ix-button', onClick: refresh, children: 'Retry' }) : null,
  ] });

  const { payments, payouts, expenses, members, activity, attention, usageEstimates } = data;
  const payoutLink = status => '/admin/withdrawals?tab=withdrawals&status=' + status;
  const expenseRecords = Array.isArray(expenses?.records?.data) ? expenses.records.data : [];
  const expenseRows = expenseRecords.map(row => [row.id, row.incurred_on, row.category, rupees(row.amount_inr),
    row.has_receipt && expenses.canRecord ? jsx.jsx(ReceiptButton, { id: row.id }) : '—']);

  return jsx.jsxs('div', { className: 'page page-wide admin-page ix-business ixd', children: [
    jsx.jsxs('header', { className: 'ixd-header', children: [
      jsx.jsx('h1', { children: 'Business Overview' }),
      jsx.jsxs('div', { className: 'ixd-header-tools', children: [
        jsx.jsxs('form', { className: 'ixd-date-form', onSubmit: event => {
          event.preventDefault(); setRange({ ...draft, page: 1 });
        }, children: [
          jsx.jsx('input', { type: 'date', required: true, value: draft.from, onChange: event => setDraft({ ...draft, from: event.target.value }), 'aria-label': 'From' }),
          jsx.jsx('input', { type: 'date', required: true, value: draft.to, min: draft.from, onChange: event => setDraft({ ...draft, to: event.target.value }), 'aria-label': 'Through' }),
          jsx.jsx('button', { className: 'ix-button', disabled: loading, children: 'Apply' }),
        ] }),
        jsx.jsx('button', { type: 'button', className: 'ix-button ix-primary', onClick: refresh, disabled: loading, children: loading ? 'Refreshing…' : 'Refresh' }),
      ] }),
    ] }),
    error ? jsx.jsx('p', { role: 'alert', className: 'field-error', children: error }) : null,

    jsx.jsx(KpiStrip, { items: [
      { label: "Today's Collections", value: rupees(payments.today.inr), delta: pctChange(payments.today.inr, payments.yesterday.inr), tone: 'violet', icon: '₹', to: '#recent-recharges' },
      { label: "Yesterday's Collections", value: rupees(payments.yesterday.inr), tone: 'blue', icon: '📅', to: '#recent-recharges' },
      { label: 'Month to Date', value: rupees(payments.month.inr), tone: 'pink', icon: '📈', to: '#recent-recharges' },
      { label: 'Lifetime Collections', value: rupees(payments.lifetime.inr), tone: 'indigo', icon: '🏦', to: '#recent-recharges' },
      { label: 'Coins Spent', value: data.spentCoins, tone: 'mint', icon: '🪙', to: '/admin/call-usage' },
      { label: 'Wallet Coins Left', value: data.walletCoins, tone: 'gold', icon: '👛', to: '/admin/members' },
      { label: 'Female Earnings (Est)', value: rupees(usageEstimates.femaleEarningsInr), tone: 'magenta', icon: '👩', to: '/admin/female-earnings?tab=earnings' },
      { label: 'Referral Rewards', value: rupees(usageEstimates.referralRewardsInr ?? 0), tone: 'pink', icon: '🎁', to: '/admin/referrals' },
      { label: 'Unpaid Liability', value: rupees(usageEstimates.availableBalanceInr ?? 0), tone: 'gold', icon: '📒', to: '/admin/female-earnings?tab=earnings' },
      { label: 'Admin Commission (Est)', value: rupees(usageEstimates.commissionInr), tone: 'purple', icon: '💼' },
    ] }),

    jsx.jsxs('div', { className: 'ixd-mid', children: [
      jsx.jsx(ActionCenter, { items: [
        ['Awaiting Verification', attention.verifications, '/admin/members?gender=Woman&status=Pending%20review'],
        ['Withdrawal Requests', attention.withdrawals, payoutLink('pending')],
        ['Failed Withdrawals', attention.failedWithdrawals, payoutLink('failed')],
        ['Failed Recharges', attention.failedPayments, '#failed-recharges'],
        ['Open Support', attention.support, '/admin/support'],
        ...(expenses.canRecord ? [['Open Reports', attention.reports, '/admin/reports']] : []),
      ] }),
      jsx.jsxs('div', { className: 'ixd-mid-center', children: [
        jsx.jsx(MiniStats, { id: 'finance', title: 'Collections, Usage and Payouts', items: [
          { label: 'Paid Payouts', value: rupees(payouts.paid?.inr ?? 0), to: payoutLink('paid'), icon: '✓' },
          { label: 'Pending', value: rupees(payouts.pending?.inr ?? 0), to: payoutLink('pending'), icon: '⏳' },
          { label: 'Approved', value: rupees(payouts.approved?.inr ?? 0), to: payoutLink('approved'), icon: '✔' },
          { label: 'Processing', value: rupees(payouts.processing?.inr ?? 0), to: payoutLink('processing'), icon: '↻' },
          { label: 'Failed', value: rupees(payouts.failed?.inr ?? 0), to: payoutLink('failed'), icon: '!' },
        ] }),
        jsx.jsx(MemberGrid, { items: [
          { label: 'Registered', value: members.registered, to: '/admin/members', icon: '👥' },
          { label: 'New Today', value: members.newAccountsToday, to: '/admin/members', icon: '✨' },
          { label: 'Online', value: members.online, to: '/admin/members?online=1', icon: '🟢' },
          { label: 'Available', value: members.available, to: '/admin/members?online=1', icon: '🙂' },
          { label: 'In Call', value: members.interacting, to: '/admin/call-usage', icon: '📞' },
          { label: 'Verified', value: members.verified, to: '/admin/members?status=Verified', icon: '✅' },
          { label: 'Audio', value: activity.audioToday, to: '/admin/call-usage', icon: '🎧' },
          { label: 'Video', value: activity.videoToday, to: '/admin/call-usage', icon: '🎥' },
        ] }),
      ] }),
      jsx.jsx('div', { className: 'ixd-mid-right', children: jsx.jsx(TrendBars, { days: data.trend }) }),
    ] }),

    jsx.jsxs('div', { className: 'ixd-charts', children: [
      jsx.jsx(IncomeChart, { days: data.trend }),
      jsx.jsx(UserDonut, { women: members.women, men: members.men }),
    ] }),

    jsx.jsxs('div', { className: 'ixd-tables', children: [
      jsx.jsx(DataCard, { title: 'Recent Accounts', headers: ['Member', 'Created'], empty: 'No accounts found.', rows: (data.latestMembers || []).map(row => [row.id, jsx.jsx(Link, { to: '/admin/members/' + row.id, children: row.display_name || row.name }), row.created_at?.slice(0, 10)]) }),
      jsx.jsx(DataCard, { title: 'Recent Withdrawals', headers: ['Request', 'Status', 'Amount'], empty: 'No withdrawals found.', rows: (data.latestPayouts || []).map(row => [row.id, jsx.jsx(Link, { to: payoutLink(row.status), children: '#' + row.id }), statusPill(row.status), rupees(row.amount)]) }),
      jsx.jsx(DataCard, { title: 'Expense Records', headers: ['Date', 'Category', 'Amount', 'Receipt'], empty: 'No expenses in this period.', rows: expenseRows }),
      jsx.jsx(DataCard, { id: 'recent-recharges', title: 'Recent Successful Recharges', headers: ['Order', 'Member', 'Amount'], empty: 'No successful recharges.', rows: (data.latestPayments || []).map(row => [row.id, '#' + row.id, jsx.jsx(Link, { to: '/admin/members/' + row.user_id + '?tab=money', children: '#' + row.user_id }), rupees(row.amount)]) }),
      jsx.jsx(DataCard, { id: 'failed-recharges', title: 'Recent Failed Recharges', headers: ['Order', 'Member', 'Amount'], empty: 'No failed recharges.', rows: (data.latestFailedPayments || []).map(row => [row.id, '#' + row.id, jsx.jsx(Link, { to: '/admin/members/' + row.user_id + '?tab=money', children: '#' + row.user_id }), row.currency + ' ' + row.amount]) }),
    ] }),

    expenseRows.length ? jsx.jsxs('div', { className: 'ixd-pager', children: [
      jsx.jsx('button', { className: 'ix-button', disabled: loading || (expenses.records?.current_page || 1) <= 1, onClick: () => setRange({ from: expenses.from, to: expenses.to, page: (expenses.records?.current_page || 1) - 1 }), children: 'Previous' }),
      jsx.jsx('button', { className: 'ix-button', disabled: loading || (expenses.records?.current_page || 1) >= (expenses.records?.last_page || 1), onClick: () => setRange({ from: expenses.from, to: expenses.to, page: (expenses.records?.current_page || 1) + 1 }), children: 'Next' }),
      jsx.jsx('span', { children: 'Page ' + (expenses.records?.current_page || 1) + ' of ' + (expenses.records?.last_page || 1) }),
      jsx.jsx('button', { className: 'ix-button', onClick: () => exportCsv('ixoya-expenses-page-' + (expenses.records?.current_page || 1) + '.csv', ['Date', 'Category', 'Description', 'Amount INR'], expenseRecords.map(row => [row.incurred_on, row.category, row.description, row.amount_inr])), children: 'Export' }),
    ] }) : null,
  ] });
}
