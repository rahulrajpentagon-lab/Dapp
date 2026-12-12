import { $ as loadModule, G as jsxModule, K as Link, R as ApiError, Z as reactModule, a as Loading, i as Button, o as ErrorBox, withdrawalAdminApi as adminFetch } from "./index-ixoya-no-otp-20261125.js?v=20261212-bank-ref";

const React = loadModule(reactModule(), 1);
const jsx = jsxModule();

const STATUS_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'reward_credited', label: 'Reward Credited' },
  { key: 'ineligible', label: 'Ineligible' },
];

export function AdminReferralPage() {
  const [tab, setTab] = React.useState('list');
  const [status, setStatus] = React.useState('all');
  const [q, setQ] = React.useState('');
  const [items, setItems] = React.useState([]);
  const [counts, setCounts] = React.useState({});
  const [stats, setStats] = React.useState({});
  const [meta, setMeta] = React.useState({ page: 1, lastPage: 1 });
  const [settings, setSettings] = React.useState(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const loadList = React.useCallback(async (page = 1) => {
    setLoading(true);
    setError('');
    try {
      const data = await adminFetch('/admin/referrals?status=' + encodeURIComponent(status) + '&q=' + encodeURIComponent(q) + '&page=' + page + '&perPage=25');
      setItems(data.items || []);
      setCounts(data.counts || {});
      setStats(data.stats || {});
      setMeta(data.meta || { page: 1, lastPage: 1 });
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not load referrals.');
    } finally {
      setLoading(false);
    }
  }, [status, q]);

  const loadSettings = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await adminFetch('/admin/referrals/settings');
      setSettings(data.settings || {});
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not load referral settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (tab === 'list') void loadList(1);
    else void loadSettings();
  }, [tab, loadList, loadSettings]);

  const saveSettings = async () => {
    if (!settings) return;
    setSaving(true);
    setError('');
    try {
      const data = await adminFetch('/admin/referrals/settings', {
        method: 'PUT',
        body: {
          enabled: !!settings.enabled,
          requiredEarningsInr: Number(settings.requiredEarningsInr || 200),
          rewardAmountInr: Number(settings.rewardAmountInr || 20),
          requireGenderVerification: !!settings.requireGenderVerification,
          maxReferralsPerUser: Number(settings.maxReferralsPerUser || 0),
          validityDays: Number(settings.validityDays || 0),
          autoApprove: !!settings.autoApprove,
        },
      });
      setSettings(data.settings || settings);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  };

  return jsx.jsxs('div', {
    className: 'page page-wide admin-page',
    children: [
      jsx.jsxs('div', { className: 'admin-page-head', children: [
        jsx.jsx('h1', { className: 'h2', children: 'Referral Management' }),
        jsx.jsx('p', { className: 'help', children: 'Female Refer & Earn programme — one-time reward when a referred friend hits the earnings target.' }),
      ] }),
      jsx.jsx(ErrorBox, { message: error }),
      jsx.jsxs('div', { className: 'admin-filter-row', children: [
        jsx.jsx('button', { type: 'button', className: `btn btn-soft${tab === 'list' ? ' on' : ''}`, onClick: () => setTab('list'), children: 'Referrals' }),
        jsx.jsx('button', { type: 'button', className: `btn btn-soft${tab === 'settings' ? ' on' : ''}`, onClick: () => setTab('settings'), children: 'Settings' }),
      ] }),
      tab === 'list' ? jsx.jsxs(React.Fragment, { children: [
        jsx.jsxs('div', { className: 'admin-detail-grid', style: { marginBottom: 14 }, children: [
          ['Total', stats.totalReferrals ?? '—'],
          ['Pending', stats.pending ?? '—'],
          ['Successful', stats.successful ?? '—'],
          ['Rewards credited', `₹${Number(stats.totalRewardsCreditedInr || 0).toFixed(0)}`],
          ['Potential pending', `₹${Number(stats.potentialPendingInr || 0).toFixed(0)}`],
        ].map(([label, value]) => jsx.jsxs('div', {
          className: 'admin-detail-cell',
          children: [jsx.jsx('span', { children: label }), jsx.jsx('strong', { children: value })],
        }, label)) }),
        jsx.jsxs('div', { className: 'admin-filter-row', children: [
          ...STATUS_FILTERS.map((item) => jsx.jsx('button', {
            type: 'button',
            className: `btn btn-soft${status === item.key ? ' on' : ''}`,
            onClick: () => setStatus(item.key),
            children: `${item.label}${counts[item.key] != null ? ` (${counts[item.key]})` : ''}`,
          }, item.key)),
          jsx.jsx('input', {
            className: 'input',
            placeholder: 'Search code, user id…',
            value: q,
            onChange: (event) => setQ(event.target.value),
            style: { minWidth: 200 },
          }),
          jsx.jsx(Button, { variant: 'soft', onClick: () => void loadList(1), children: 'Search' }),
        ] }),
        loading ? jsx.jsx(Loading, { label: 'Loading referrals…' }) : null,
        !loading && !items.length ? jsx.jsx('p', { className: 'muted', children: 'No referrals in this filter.' }) : null,
        items.map((row) => jsx.jsxs('section', {
          className: 'ac-panel',
          style: { marginBottom: 12 },
          children: [
            jsx.jsxs('div', { className: 'admin-row-actions', style: { justifyContent: 'space-between' }, children: [
              jsx.jsxs('div', { children: [
                jsx.jsx('strong', { children: `#${row.id} · ${row.code || '—'}` }),
                jsx.jsx('div', { className: 'help', children: row.status }),
              ] }),
              jsx.jsx('div', { className: 'help', children: row.registeredAt ? new Date(row.registeredAt).toLocaleString() : '—' }),
            ] }),
            jsx.jsxs('div', { className: 'admin-detail-grid', style: { marginTop: 10 }, children: [
              ['Referrer', row.referrer?.name ? jsx.jsx(Link, { to: `/admin/members/${row.referrer.id}`, children: `${row.referrer.name} (#${row.referrer.id})` }) : `#${row.referrer?.id}`],
              ['Referred', row.referred?.name ? jsx.jsx(Link, { to: `/admin/members/${row.referred.id}`, children: `${row.referred.name} (#${row.referred.id})` }) : `#${row.referred?.id}`],
              ['Eligible earnings', `₹${Number(row.eligibleEarningsInr || 0).toFixed(0)} / ₹${Number(row.requiredEarningsInr || 0).toFixed(0)}`],
              ['Reward', `₹${Number(row.rewardAmountInr || 0).toFixed(0)}`],
              ['Credited', row.rewardedAt ? new Date(row.rewardedAt).toLocaleString() : '—'],
              ['Txn', row.rewardTransactionRef || '—'],
            ].map(([label, value]) => jsx.jsxs('div', {
              className: 'admin-detail-cell',
              children: [jsx.jsx('span', { children: label }), jsx.jsx('strong', { children: value })],
            }, label)) }),
          ],
        }, row.id)),
        meta.lastPage > 1 ? jsx.jsxs('div', { className: 'admin-filter-row', children: [
          jsx.jsx(Button, { variant: 'soft', disabled: meta.page <= 1, onClick: () => void loadList(meta.page - 1), children: 'Prev' }),
          jsx.jsx('span', { className: 'help', children: `Page ${meta.page} / ${meta.lastPage}` }),
          jsx.jsx(Button, { variant: 'soft', disabled: meta.page >= meta.lastPage, onClick: () => void loadList(meta.page + 1), children: 'Next' }),
        ] }) : null,
      ] }) : null,
      tab === 'settings' ? (
        loading || !settings ? jsx.jsx(Loading, { label: 'Loading settings…' }) : jsx.jsxs('section', {
          className: 'ac-panel',
          children: [
            jsx.jsxs('label', { className: 'admin-detail-cell', children: [
              jsx.jsx('span', { children: 'Programme enabled' }),
              jsx.jsx('input', { type: 'checkbox', checked: !!settings.enabled, onChange: (e) => setSettings({ ...settings, enabled: e.target.checked }) }),
            ] }),
            jsx.jsxs('label', { className: 'admin-detail-cell', children: [
              jsx.jsx('span', { children: 'Required earnings (₹)' }),
              jsx.jsx('input', { className: 'input', type: 'number', value: settings.requiredEarningsInr ?? 200, onChange: (e) => setSettings({ ...settings, requiredEarningsInr: e.target.value }) }),
            ] }),
            jsx.jsxs('label', { className: 'admin-detail-cell', children: [
              jsx.jsx('span', { children: 'Referral reward (₹)' }),
              jsx.jsx('input', { className: 'input', type: 'number', value: settings.rewardAmountInr ?? 20, onChange: (e) => setSettings({ ...settings, rewardAmountInr: e.target.value }) }),
            ] }),
            jsx.jsxs('label', { className: 'admin-detail-cell', children: [
              jsx.jsx('span', { children: 'Require gender verification' }),
              jsx.jsx('input', { type: 'checkbox', checked: !!settings.requireGenderVerification, onChange: (e) => setSettings({ ...settings, requireGenderVerification: e.target.checked }) }),
            ] }),
            jsx.jsxs('label', { className: 'admin-detail-cell', children: [
              jsx.jsx('span', { children: 'Auto-approve rewards' }),
              jsx.jsx('input', { type: 'checkbox', checked: !!settings.autoApprove, onChange: (e) => setSettings({ ...settings, autoApprove: e.target.checked }) }),
            ] }),
            jsx.jsxs('label', { className: 'admin-detail-cell', children: [
              jsx.jsx('span', { children: 'Max referrals per user (0 = unlimited)' }),
              jsx.jsx('input', { className: 'input', type: 'number', value: settings.maxReferralsPerUser ?? 0, onChange: (e) => setSettings({ ...settings, maxReferralsPerUser: e.target.value }) }),
            ] }),
            jsx.jsxs('label', { className: 'admin-detail-cell', children: [
              jsx.jsx('span', { children: 'Validity days (0 = unlimited)' }),
              jsx.jsx('input', { className: 'input', type: 'number', value: settings.validityDays ?? 0, onChange: (e) => setSettings({ ...settings, validityDays: e.target.value }) }),
            ] }),
            jsx.jsx('p', { className: 'help', children: 'Reward frequency is always one-time per referred member.' }),
            jsx.jsx(Button, { onClick: () => void saveSettings(), disabled: saving, children: saving ? 'Saving…' : 'Save settings' }),
          ],
        })
      ) : null,
    ],
  });
}
