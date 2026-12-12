import { withdrawalAdminApi, $ as loadModule, Z as reactModule, K as Link } from './index-ixoya-no-otp-20261125.js?v=20261211-chat-exact';

const React = loadModule(reactModule(), 1);
const h = React.createElement;
const base = '/admin/recharges';
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const date = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
const writeMoney = value => value == null ? 'Unavailable' : money.format(Number(value));
const credits = value => value == null ? "Unavailable" : Number(value).toLocaleString("en-IN", {minimumFractionDigits: 2, maximumFractionDigits: 2}) + " cr";
const writeDate = value => {
  if (!value) return 'Unavailable';
  const parsed = new Date(value.includes('T') ? value : value.replace(' ', 'T') + '+05:30');
  return Number.isNaN(parsed.getTime()) ? 'Unavailable' : date.format(parsed);
};
const tabs = [
  ['overview', 'Overview'], ['recharges', 'Recharges'], ['spending', 'Spending History'],
  ['wallets', 'User Wallets'], ['refunds', 'Refunds'], ['reconciliation', 'Payment Reconciliation'],
];
const dates = [
  ['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'Last 7 days'], ['month30', 'Last 30 days'],
  ['this_month', 'This month'], ['last_month', 'Last month'], ['custom', 'Custom range'], ['all', 'All time'],
];
const statuses = {
  paid: 'Successful', pending: 'Pending', processing: 'Processing', failed: 'Failed',
  cancelled: 'Cancelled', canceled: 'Cancelled', refunded: 'Refunded', partially_refunded: 'Partially refunded',
  credited: 'Credited', credit_pending: 'Wallet credit pending', not_credited: 'No credit', refund_pending: 'Refund pending',
  posted: 'Posted', ended: 'Ended', active: 'Active', missed: 'Missed', connected: 'Connected',
};
const services = {
  message: 'Text message', message_voice: 'Voice note', message_image: 'Photo message',
  audio: 'Audio call', video_open: 'Video call', video_mask: 'Masked video call',
  purchase: 'Recharge', adjust: 'Wallet adjustment', refund: 'Refund', bonus: 'Wallet bonus',
};
const initial = { period: 'today', tab: 'recharges', page: 1 };
const queryString = filters => new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '' && value != null)).toString();
const request = (path, options) => withdrawalAdminApi(base + path, options);
const control = (value, label) => [value, label];

function Field({ label, value = '', set, options, type = 'text', placeholder }) {
  return h('label', { className: 'ix-fin-field' }, h('span', null, label),
    options ? h('select', { value, onChange: e => set(e.target.value) },
      options.map(([key, text]) => h('option', { key, value: key }, text)))
      : h('input', { type, value, onChange: e => set(e.target.value), placeholder, ...(type === 'number' ? { min: 0, step: '0.01' } : {}) }));
}

function Status({ value }) {
  return h('span', { className: 'ix-fin-status', 'data-status': value }, statuses[value] || value || 'Unavailable');
}

function Member({ row, open, peer = false }) {
  const id = peer ? row.recipientId : row.userId;
  const name = peer ? row.recipient : row.name;
  const photo = peer ? row.recipientPhoto : row.photo;
  if (!id) return h('span', { className: 'ix-fin-muted' }, 'Unrecorded');
  return h('button', { className: 'ix-fin-person', type: 'button', onClick: () => open('member', id) },
    photo ? h('img', { src: photo, alt: '', loading: 'lazy', width: 28, height: 28 }) : h('span', { className: 'ix-fin-avatar', 'aria-hidden': true }, (name || '#').charAt(0)),
    h('span', null, h('strong', null, name || ('Member #' + id)), h('small', null, '#' + id + (row.email && !peer ? ' · ' + row.email : ''))));
}

function ReportTable({ tab, rows, open }) {
  const spending = tab === 'spending' || tab === 'ledger';
  const wallet = tab === 'wallets';
  const headers = wallet ? ['Member', 'Wallet balance', 'Period spending', 'Account']
    : spending ? ['ID / IST', 'Paying member', 'Recipient', 'Service / quantity', 'Amount', 'Balance before / after', 'Earnings / commission est.', 'Status']
      : ['Recharge / IST', 'Member', 'Amount', 'Payment', 'Wallet credit', 'Wallet balance', ''];
  if (!rows?.length) return h('p', { className: 'ix-fin-empty' }, 'No transactions match these filters.');
  const cell = (value, className) => h('td', { className }, value);
  return h('div', { className: 'ix-fin-table-scroll' }, h('table', { className: 'ix-fin-table' },
    h('thead', null, h('tr', null, headers.map((header, index) => h('th', { key: index, scope: 'col' }, header || 'Details')))),
    h('tbody', null, rows.map(row => {
      const member = h(Member, { row, open });
      const time = h('div', { className: 'ix-fin-stack' }, h('strong', null, '#' + row.id), h('small', null, writeDate(row.createdAt)));
      return h('tr', { key: row.id ?? row.userId },
        ...(wallet ? [cell(member), cell(credits(row.balance), 'ix-fin-number'), cell(credits(row.periodSpending), 'ix-fin-number'), cell(h(Status, { value: row.status }))]
          : spending ? [
            cell(time), cell(member), cell(h(Member, { row, open, peer: true })),
            cell(h('div', { className: 'ix-fin-stack' }, (row.randomMatch ? 'Random ? ' : '') + (services[row.type] || row.type),
              h('small', null, row.seconds != null ? row.seconds + 's · ' + credits(row.ratePerMinute) + '/min' : row.quantity != null ? row.quantity + ' item' : ''))),
            cell(credits(row.amount), 'ix-fin-number'),
            cell(h('div', { className: 'ix-fin-stack' }, credits(row.balanceBefore), h('strong', null, credits(row.balanceAfter)))),
            cell(h('div', { className: 'ix-fin-stack' }, writeMoney(row.recipientEarningsEstimate), h('small', {title: row.earningsBasis}, writeMoney(row.commissionEstimate)))),
            cell(h(Status, { value: row.status })),
          ] : [
            cell(time), cell(member), cell(writeMoney(tab === 'refunds' ? row.refundedAmount : row.amount), 'ix-fin-number'),
            cell(h('div', { className: 'ix-fin-stack' }, h(Status, { value: row.status }), h('small', null, [row.provider, row.method].filter(Boolean).join(' · ')))),
            cell(h(Status, { value: row.walletCredit })), cell(credits(row.balance), 'ix-fin-number'),
            cell(h('button', { className: 'ix-fin-button', onClick: () => open('payment', row.id) }, 'View details')),
          ]));
    }))));
}

function Ranking({ label, rows, count, open, wallet = false }) {
  return h('section', { className: 'ix-fin-card' }, h('h3', null, label),
    rows?.length ? h('ol', { className: 'ix-fin-sorted' }, rows.map(row => h('li', { key: row.id ?? row.name },
      row.id ? h('button', { className: 'ix-fin-link', onClick: () => open('member', row.id) }, row.name || '#' + row.id) : services[row.name] || row.name,
      h('strong', null, count ? row.count.toLocaleString('en-IN') : wallet ? credits(row.amount) : writeMoney(row.amount)))))
      : h('p', { className: 'ix-fin-muted' }, 'No activity for this period.'));
}

function Trend({ data }) {
  const [mode, setMode] = React.useState('day');
  const [metric, setMetric] = React.useState('recharge');
  const [selected, select] = React.useState(null);
  const points = mode === 'month' ? data.monthlyTrend || [] : data.trend;
  const point = points.find(row => row.date === selected) ?? points.at(-1);
  const max = Math.max(1, ...points.map(row => row[metric]));
  return h('section', { className: 'ix-fin-card ix-fin-trend' },
    h('div', { className: 'ix-fin-trend-head' }, h('h3', null, 'Money movement'),
      h(Field, { label: 'Group by', value: mode, set: setMode, options: [['day', 'Day'], ['month', 'Month']] }),
      h(Field, { label: 'Metric', value: metric, set: setMetric, options: [['recharge', 'Recharges'], ['spending', 'Spending'], ['refund', 'Recorded refunds']] })),
    h('div', { className: 'ix-fin-chart', 'aria-label': 'Trend chart' }, points.map(row => h('button', {
      type: 'button', key: row.date, 'aria-pressed': point?.date === row.date,
      'aria-label': row.date + ', ' + (metric === 'spending' ? credits(row[metric]) : writeMoney(row[metric])), title: row.date + ': ' + (metric === 'spending' ? credits(row[metric]) : writeMoney(row[metric])),
      onClick: () => select(row.date), style: { '--bar': Math.max(2, 100 * row[metric] / max) + '%' },
    }))),
    point ? h('div', { className: 'ix-fin-chart-detail', 'aria-live': 'polite' }, h('strong', null, point.date),
      ' Recharges ' + writeMoney(point.recharge) + ' · Spending ' + credits(point.spending) + ' · Recorded refunds ' + writeMoney(point.refund)) : null,
    h('p', { className: 'ix-fin-muted' }, mode === 'day' ? 'Daily graph shows up to 31 days, ending at the selected range boundary.' : 'Report dates use IST.'));
}

function SummaryCards({ data, expanded = false }) {
  const cards = [
    ['Today’s recharges', writeMoney(data.todayRecharge)], ['Today’s successful recharges', data.todaySuccessCount],
    ['Today’s spending', credits(data.todaySpending)], ['Available wallet balance', credits(data.walletBalance)],
    ['Today’s female earnings · estimate', writeMoney(data.todayEarningsEstimate)], ['Today’s commission · estimate', writeMoney(data.todayCommissionEstimate)],
    ['Pending recharge amount', writeMoney(data.pendingAmount)], ['Failed recharge amount', writeMoney(data.failedAmount)],
    ['Recorded refunds', writeMoney(data.refundAmount)], ['Lifetime gross recharges', writeMoney(data.lifetimeRecharge)],
  ];
  if (expanded) cards.push(
    ['Period female earnings ? estimate', writeMoney(data.rangeEarnings?.earnings)],
    ['Period commission ? estimate', writeMoney(data.rangeEarnings?.commission)],
    ['Recorded gateway fees', writeMoney(data.gatewayFees == null ? null : data.gatewayFees / 100)],
  );
  return h('div', { className: 'ix-fin-metrics' }, cards.map(([label, value]) =>
    h('article', { key: label, className: 'ix-fin-card' }, h('span', null, label), h('strong', null, value))));
}

function Overview({ data, open }) {
  return h(React.Fragment, null,
    h(SummaryCards, { data, expanded: true }),
    h('p', { className: 'ix-fin-muted' }, 'Recharges are gross customer payments. Wallet balances, adjustments, and spending are shown in credits (cr). Gateway collections, refunds, and earnings are in INR. Earnings and commission are estimated from matched wallet charges, using the recorded billing policy where available. Recorded fees and refunds reflect available gateway data.'),
    h(Trend, { data }),
    h('div', { className: 'ix-fin-rankings' },
      h(Ranking, { label: 'Top recharging members', rows: data.topRecharge, open }),
      h(Ranking, { label: 'Top spending members', wallet: true, rows: data.topSpending, open }),
      h(Ranking, { label: 'Highest current wallet balances', wallet: true, rows: data.topBalances, open }),
      h(Ranking, { label: 'Most frequent recharges', rows: data.frequentRecharge, open, count: true }),
      h(Ranking, { label: 'Spending by service', wallet: true, rows: data.categories, open }),
      h(Ranking, { label: 'Most used paid services', rows: [...data.categories].sort((a, b) => b.count - a.count), open, count: true }),
      h('section', { className: 'ix-fin-card' }, h('h3', null, 'Payment outcomes'),
        h('ul', { className: 'ix-fin-sorted' }, data.statuses.map(row => h('li', { key: row.status }, h(Status, { value: row.status }), h('strong', null, row.count + ' · ' + writeMoney(row.amount))))))));
}

function Facts({ items }) {
  return h('dl', { className: 'ix-fin-facts' }, items.map(([label, value]) =>
    h('div', { key: label }, h('dt', null, label), h('dd', null, value ?? 'Unavailable'))));
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const button = document.createElement('a');
  button.href = url;
  button.download = filename;
  button.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function MemberHistory({ id, filters, open }) {
  const [tab, setTab] = React.useState('ledger');
  const [page, setPage] = React.useState(1);
  const source = queryString({ period: filters.period, from: filters.from, to: filters.to, tab, page, user_id: id });
  const result = useReport(source);
  return h('section', { className: 'ix-fin-history' },
    h('div', { className: 'ix-fin-inline' },
      h('button', { type: 'button', className: 'ix-fin-button', 'aria-pressed': tab === 'ledger', onClick: () => { setTab('ledger'); setPage(1); } }, 'Wallet ledger'),
      h('button', { type: 'button', className: 'ix-fin-button', 'aria-pressed': tab === 'spending', onClick: () => { setTab('spending'); setPage(1); } }, 'Spending history'),
      h('button', { type: 'button', className: 'ix-fin-button', onClick: () => request('/export?' + source + '&format=csv', { responseType: 'blob' })
        .then(blob => download(blob, 'ixoya-wallet-' + id + '.csv')).catch(error => result.setError(error.message)) }, 'Export statement')),
    result.error ? h('p', { role: 'alert', className: 'ix-fin-error' }, result.error) : null,
    result.data ? h(React.Fragment, null, h(ReportTable, { rows: result.data.data, tab, open }),
      h(PageControl, { data: result.data, change: setPage })) : h('p', { role: 'status' }, 'Loading member transactions…'));
}

function useReport(source, poll = false, enabled = true) {
  const [state, setState] = React.useState({ source, data: null, error: '' });
  const [revision, setRevision] = React.useState(0);
  React.useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    let running = false;
    const load = async () => {
      if (running) return;
      running = true;
      try {
        const data = await request('?' + source);
        if (live) setState({ source, data, error: '' });
      } catch (error) {
        if (live) setState(old => ({ ...old, source, error: error.message }));
      } finally { running = false; }
    };
    setState({ source, data: null, error: '' });
    void load();
    const timer = poll ? window.setInterval(() => { if (!document.hidden) void load(); }, 35000) : null;
    return () => { live = false; if (timer !== null) window.clearInterval(timer); };
  }, [source, poll, revision, enabled]);
  return { data: state.source === source ? state.data : null, error: state.source === source ? state.error : '', reload: () => setRevision(value => value + 1), setError: error => setState(old => ({ ...old, error })) };
}

function PageControl({ data, change }) {
  return h('nav', { className: 'ix-fin-pages', 'aria-label': 'Transaction pages' },
    h('button', { className: 'ix-fin-button', disabled: !data.prev_page_url, onClick: () => change(data.current_page - 1) }, 'Previous'),
    h('span', null, 'Page ' + data.current_page),
    h('button', { className: 'ix-fin-button', disabled: !data.next_page_url, onClick: () => change(data.current_page + 1) }, 'Next'));
}

function Detail({ selection, close, open, filters, refresh }) {
  const dialog = React.useRef(null);
  const [content, setContent] = React.useState(null);
  const [error, setError] = React.useState('');
  const [action, setAction] = React.useState('');
  const [reason, setReason] = React.useState('');
  const [amount, setAmount] = React.useState('');
  const [working, setWorking] = React.useState(false);
  const requestId = React.useRef(null);
  const isPayment = selection.kind === 'payment';
  const path = (isPayment ? '/payments/' : '/members/') + selection.id;
  const load = React.useCallback(() => request(path), [path]);
  React.useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  React.useEffect(() => {
    let live = true;
    load().then(value => { if (live) setContent(value); }).catch(cause => { if (live) setError(cause.message); });
    return () => { live = false; };
  }, [load]);

  const member = content?.member;
  const payment = content?.payment;

  async function act(event) {
    event.preventDefault();
    if (working) return;
    setWorking(true);
    setError('');
    try {
      const id = requestId.current ?? payment?.refundRequestId ?? window.crypto.randomUUID();
      requestId.current = id;
      const body = { reason, confirmed: true };
      if (action === 'adjust' || action === 'refund') body.request_id = id;
      if (action === 'adjust') body.amount = amount;
      await request(path + '/' + action, { method: 'POST', body });
      setContent(await load());
      setAction('');
      setReason('');
      setAmount('');
      requestId.current = null;
      refresh();
    } catch (cause) {
      setError(cause.message);
      if (action === 'refund') {
        // Reopening the saved request retains its retry key and original reason.
        const latest = await load().catch(() => null);
        if (latest) setContent(latest);
      }
    } finally {
      setWorking(false);
    }
  }
  const retryRefund = payment?.status === 'refund_pending' && payment.refundRequestId && !payment.gatewayRefundId;
  const canRefund = payment?.provider === 'razorpay' && payment.walletCredit !== 'credited'
    && (retryRefund || ['pending', 'failed', 'processing'].includes(payment.status));
  const actionLabels = { note: 'Add internal note', recheck: 'Verify & Reconcile', refund: 'Request full refund', adjust: 'Post wallet adjustment' };
  function chooseAction(key) {
    requestId.current = null;
    const originalReason = key === 'refund' && retryRefund
      ? content.actions.find(entry => entry.action === 'refund_reserved')?.reason || '' : '';
    setReason(originalReason);
    setAction(key);
  }

  return h('dialog', { className: 'ix-fin-dialog', ref: dialog, onCancel: event => { event.preventDefault(); if (!working) close(); }, 'aria-labelledby': 'ix-fin-detail-title' },
    h('header', { className: 'ix-fin-dialog-head' }, h('h2', { id: 'ix-fin-detail-title' }, isPayment ? 'Recharge #' + selection.id : 'Member wallet #' + selection.id),
      h('button', { className: 'ix-fin-button', disabled: working, onClick: close }, 'Close')),
    error ? h('p', { className: 'ix-fin-error', role: 'alert' }, error) : null,
    !content ? error ? null : h('p', { role: 'status' }, 'Loading financial details…') : h(React.Fragment, null,
      h('section', { className: 'ix-fin-card' },
        h('div', { className: 'ix-fin-inline' },
          member.photo ? h('img', { className: 'ix-fin-detail-avatar', src: member.photo, alt: '' }) : null,
          h('h3', null, member.name), h(Link, { className: 'ix-fin-link', to: '/admin/members/' + member.id + '?tab=money' }, 'Open member profile')),
        h(Facts, { items: [
          ['User ID', member.id], ['Email', member.email], ['Mobile', member.phone], ['Account', member.status],
          ['Verification', member.verified ? 'Verified' : 'Unverified'], ['Presence', member.online ? 'Online' : 'Offline'],
          ['Registered · IST', writeDate(member.registeredAt)], ['Current wallet balance', credits(member.balance)],
          ['Today’s recharges', writeMoney(member.todayRecharge)], ['Lifetime recharges', writeMoney(member.lifetimeRecharge)],
          ['Today’s spending', credits(member.todaySpending)], ['Lifetime spending', credits(member.lifetimeSpending)],
          ['Recorded refunds', writeMoney(member.refundsRecorded)], ['Manual adjustments', credits(member.adjustments)], ['Bonus credits issued', credits(member.bonusesCredited)],
          ['Successful / failed', member.successfulRecharges + ' / ' + member.failedRecharges], ['Average recharge', writeMoney(member.averageRecharge)],
          ['Last recharge', member.lastRecharge == null ? null : writeMoney(member.lastRecharge) + ' · ' + writeDate(member.lastRechargeAt)],
        ] })),
      payment ? h('section', { className: 'ix-fin-card' }, h('h3', null, 'Payment and wallet credit'),
        h(Facts, { items: [
          ['Amount', writeMoney(payment.amount)], ['Payment status', h(Status, { value: payment.status })], ['Wallet credit', h(Status, { value: payment.walletCredit })],
          ['Gateway', payment.provider], ['Payment method', payment.method], ['Gateway order', payment.orderId], ['Gateway payment', payment.paymentId],
          ['Wallet before credit', credits(content.credit?.balanceBefore)], ['Wallet after credit', credits(content.credit?.balanceAfter)],
          ['Created · IST', writeDate(payment.createdAt)], ['Payment completed · IST', writeDate(payment.completedAt)],
          ['Last wallet transaction · IST', writeDate(payment.lastTransaction)], ['Gateway fee', writeMoney(payment.gatewayFee)],
          ['Tax', writeMoney(payment.gatewayTax)], ['Net settlement', writeMoney(payment.settlementAmount)],
          ['Settlement status', payment.settlementStatus], ['Settlement date', payment.settlementDate ? writeDate(payment.settlementDate) : null],
          ['Recorded refund', writeMoney(payment.refundedAmount)], ['Gateway refund ID', payment.gatewayRefundId],
          ['Failure reason', payment.failure],
        ] }),
        (payment.refundedAmount > 0 && payment.walletCredit === 'credited') ? h('p', {className: 'ix-fin-error'}, 'A gateway refund was recorded after the wallet credit. Review the member ledger before posting an adjustment.') : null,
        payment.gateway ? h('details', null, h('summary', null, 'Verified gateway response'), h('pre', null, JSON.stringify(payment.gateway, null, 2))) : null,
        h('div', { className: 'ix-fin-inline' },
          h('button', { className: 'ix-fin-button', onClick: () => chooseAction('note') }, actionLabels.note),
          payment.provider === 'razorpay' ? h('button', { className: 'ix-fin-button', onClick: () => chooseAction('recheck') }, actionLabels.recheck) : null,
          canRefund ? h('button', { className: 'ix-fin-button', onClick: () => chooseAction('refund') }, retryRefund ? 'Retry refund' : actionLabels.refund) : null,
          h('button', { className: 'ix-fin-button', onClick: () => request('/export?tab=recharges&period=all&format=excel&payment_id=' + payment.id, { responseType: 'blob' })
            .then(blob => download(blob, 'ixoya-recharge-' + payment.id + '.xml')).catch(cause => setError(cause.message)) }, 'Download transaction record')))
        : h('button', { className: 'ix-fin-button', onClick: () => chooseAction('adjust') }, actionLabels.adjust),
      action ? h('form', { className: 'ix-fin-card ix-fin-action', onSubmit: act },
        h('h3', null, actionLabels[action]),
        action === 'adjust' ? h('label', { className: 'ix-fin-field' }, 'Signed amount in wallet credits',
          h('input', { required: true, type: 'number', step: '.01', value: amount, onChange: event => setAmount(event.target.value), placeholder: 'Positive to credit; negative to debit' })) : null,
        action === 'refund' ? h('p', { className: 'ix-fin-muted' }, 'Requires a verified captured payment that has never been credited. The checkout is held while Razorpay confirms the full refund.') : null,
        h('label', { className: 'ix-fin-field' }, 'Reason', h('textarea', { required: true, minLength: 5, maxLength: 500, value: reason, onChange: event => setReason(event.target.value) })),
        h('div', { className: 'ix-fin-inline' },
          h('button', { className: 'ix-fin-button primary', type: 'submit', disabled: working }, working ? 'Working…' : action === 'note' ? 'Save note' : 'Confirm ' + action),
          h('button', { className: 'ix-fin-button', type: 'button', disabled: working, onClick: () => setAction('') }, 'Cancel'))) : null,
      h(MemberHistory, { key: member.id, id: member.id, filters, open }),
      h('details', { className: 'ix-fin-card' }, h('summary', null, 'Audit history'),
        content.actions.length ? h('ul', { className: 'ix-fin-audits' }, content.actions.map(entry =>
          h('li', { key: entry.id }, h('strong', null, entry.action.replaceAll('_', ' ')), ' · ' + entry.actor_email + ' · ' + writeDate(entry.created_at),
            h('p', null, entry.reason), entry.before || entry.after ? h('pre', null, JSON.stringify({
              before: entry.before ? JSON.parse(entry.before) : null, after: entry.after ? JSON.parse(entry.after) : null,
            }, null, 2)) : null))) : h('p', { className: 'ix-fin-muted' }, 'No admin activity recorded.'))));
}

export function AdminRechargeDashboard() {
  const [filters, setFilters] = React.useState(initial);
  const [draft, setDraft] = React.useState(initial);
  const [selected, setSelected] = React.useState(() => {
    const id = Number(new URLSearchParams(location.search).get('member'));
    return Number.isSafeInteger(id) && id > 0 ? {kind: 'member', id} : null;
  });
  const [exporting, setExporting] = React.useState(false);
  const tab = filters.tab;
  const result = useReport(queryString(filters), true);
  const summary = useReport(queryString({ tab: "overview", summary: 1, period: filters.period, from: filters.from, to: filters.to }), true, tab === "recharges");
  const open = (kind, id) => { if (id) setSelected({ kind, id }); };
  const changeTab = value => {
    const dateFilters = { period: filters.period, from: filters.from, to: filters.to };
    const next = { ...initial, ...dateFilters, tab: value };
    setFilters(next);
    setDraft(next);
  };
  const set = (name, value) => setDraft(state => ({ ...state, [name]: value }));
  const field = (name, label, options, type, placeholder) => h(Field, {
    key: name, label, value: draft[name], set: value => set(name, value), options, type, placeholder,
  });
  const any = label => control('', label);
  const pay = ['recharges', 'reconciliation', 'refunds'].includes(tab);
  async function doExport(format) {
    if (exporting) return;
    setExporting(true);
    try {
      const blob = await request('/export?' + queryString({ ...filters, format }), { responseType: 'blob' });
      download(blob, 'ixoya-' + tab + '.' + (format === 'excel' ? 'xml' : 'csv'));
    } catch (error) { result.setError(error.message); }
    finally { setExporting(false); }
  }

  return h('section', { className: 'ix-finance' },
    h('header', { className: 'ix-fin-heading' }, h('div', null, h('h1', null, 'Recharges'), h('p', null, 'Wallet activity and gateway reconciliation · IST')),
      h('button', { className: 'ix-fin-button', onClick: result.reload }, 'Refresh')),
    h('nav', { className: 'ix-fin-tabs', 'aria-label': 'Recharge dashboard' }, tabs.map(([id, label]) =>
      h('button', { type: 'button', key: id, 'aria-current': id === tab ? 'page' : undefined, onClick: () => changeTab(id) }, label))),
    tab === 'recharges' && summary.data ? h(SummaryCards, { data: summary.data }) : null,
    h('form', { className: 'ix-fin-filters', onSubmit: event => { event.preventDefault(); setFilters({ ...draft, tab, page: 1 }); } },
      field('period', 'Period', dates),
      draft.period === 'custom' ? [field('from', 'From date', null, 'date'), field('to', 'To date', null, 'date')] : null,
      tab !== 'overview' ? field('q', 'Search', null, 'search', 'Name, email, phone or transaction ID') : null,
      pay ? [
        field('status', 'Payment status', [any('Any status'), ...['paid', 'pending', 'processing', 'failed', 'cancelled', 'refunded', 'partially_refunded', 'refund_pending'].map(key => control(key, statuses[key]))]),
        field('credit', 'Wallet credit', [any('Any credit status'), control('credited', 'Credited'), control('not_credited', 'No ledger credit')]),
        field('provider', 'Gateway', [any('Any gateway'), control('razorpay', 'Razorpay'), control('cashfree', 'Cashfree')]),
        field('method', 'Payment method', [any('Any method'), ...['upi', 'card', 'netbanking', 'wallet', 'emi'].map(key => control(key, key.toUpperCase()))]),
        field('min', 'Minimum INR', null, 'number'), field('max', 'Maximum INR', null, 'number'),
      ] : null,
      tab === 'spending' ? [
        field('category', 'Service', [any('All paid services'), ...Object.entries(services).slice(0, 6), ['random', 'Random calls']]),
        field('recipient', 'Recipient', null, 'search', 'Name or user ID'),
      ] : null,
      tab !== 'overview' ? field('sort', 'Sort', tab === 'wallets' ? [['latest', 'Highest wallet balance'], ['spending', 'Highest period spending']] : [
        ['latest', 'Latest first'], ['oldest', 'Oldest first'], ['highest', 'Highest amount'], ['lowest', 'Lowest amount'],
        ...(pay ? [['spending', 'Highest lifetime spending'], ['balance', 'Highest wallet balance']] : []),
      ]) : null,
      h('div', { className: 'ix-fin-inline ix-fin-filter-actions' },
        h('button', { className: 'ix-fin-button primary', type: 'submit' }, 'Apply filters'),
        h('button', { className: 'ix-fin-button', type: 'button', onClick: () => { const next = { ...initial, tab }; setDraft(next); setFilters(next); } }, 'Reset filters'))),
    tab !== 'overview' ? h('div', { className: 'ix-fin-inline ix-fin-exports' },
      h('button', { className: 'ix-fin-button', disabled: exporting, onClick: () => void doExport('csv') }, 'Export CSV'),
      h('button', { className: 'ix-fin-button', disabled: exporting, onClick: () => void doExport('excel') }, 'Export Excel')) : null,
    result.error ? h('p', { className: 'ix-fin-error', role: 'alert' }, result.error) : null,
    result.data ? tab === 'overview' ? h(Overview, { data: result.data, open }) : h(React.Fragment, null,
      h(ReportTable, { tab, rows: result.data.data, open }),
      h(PageControl, { data: result.data, change: page => setFilters(previous => ({ ...previous, page })) }))
      : result.error ? null : h('p', { role: 'status', className: 'ix-fin-empty' }, 'Loading financial activity…'),
    selected ? h(Detail, { key: selected.kind + selected.id, selection: selected, filters, close: () => setSelected(null), open, refresh: result.reload }) : null);
}
