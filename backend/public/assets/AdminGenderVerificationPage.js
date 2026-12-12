import {
  $ as loadModule,
  G as jsxModule,
  R as ApiError,
  Z as reactModule,
  a as Loading,
  i as Button,
  o as ErrorBox,
  withdrawalAdminApi as adminFetch,
} from "./index-ixoya-no-otp-20261125.js?v=20261212-gender-verif";

const React = loadModule(reactModule(), 1);
const jsx = jsxModule();

const AUDIENCE = [
  { key: 'both', label: 'Men & women' },
  { key: 'male', label: 'Men only' },
  { key: 'female', label: 'Women only' },
];

const TARGET_MODE = [
  { key: 'unverified', label: 'Unverified only (default)' },
  { key: 'verified', label: 'Verified only (re-verify)' },
  { key: 'all', label: 'All users' },
];

const SOURCE_FILTER = [
  { key: '', label: 'All sources' },
  { key: 'withdrawal', label: 'Withdrawal' },
  { key: 'admin_initiated', label: 'Admin-initiated' },
  { key: 'admin_reverification', label: 'Re-verification' },
  { key: 'onboarding', label: 'Onboarding' },
];

function emptyForm() {
  return {
    title: 'Confirm your gender verification',
    description: 'Record a short video reading the on-screen numbers so we can verify your profile.',
    enabled: true,
    mandatory: false,
    audience: 'both',
    targetMode: 'unverified',
    onlineOnly: false,
    activeOnly: false,
    allUnverified: true,
    memberIdsText: '',
    frequency: 'until_action',
    startsAt: '',
    endsAt: '',
  };
}

function parseMemberIds(text) {
  return String(text || '')
    .split(/[\s,;]+/)
    .map((value) => Number(value.trim()))
    .filter((value) => Number.isInteger(value) && value > 0);
}

function Stat({ label, value }) {
  return jsx.jsxs('div', {
    className: 'ac-panel',
    style: { padding: 14, minWidth: 140 },
    children: [
      jsx.jsx('div', { className: 'help', children: label }),
      jsx.jsx('strong', { style: { fontSize: '1.35rem' }, children: Number(value || 0).toLocaleString('en-IN') }),
    ],
  });
}

export function AdminGenderVerificationPage() {
  const [tab, setTab] = React.useState('dashboard');
  const [stats, setStats] = React.useState(null);
  const [settings, setSettings] = React.useState({ adminInitiatedEnabled: true });
  const [campaigns, setCampaigns] = React.useState([]);
  const [form, setForm] = React.useState(emptyForm);
  const [matchCount, setMatchCount] = React.useState(null);
  const [status, setStatus] = React.useState('pending');
  const [source, setSource] = React.useState('');
  const [q, setQ] = React.useState('');
  const [items, setItems] = React.useState([]);
  const [meta, setMeta] = React.useState({ page: 1, lastPage: 1, total: 0 });
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [notice, setNotice] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [busyId, setBusyId] = React.useState(null);
  const [rejectReason, setRejectReason] = React.useState({});

  const loadDashboard = React.useCallback(async () => {
    const data = await adminFetch('/admin/gender-verifications/dashboard');
    setStats(data.stats || null);
    setSettings(data.settings || { adminInitiatedEnabled: true });
  }, []);

  const loadCampaigns = React.useCallback(async () => {
    const data = await adminFetch('/admin/gender-verifications/campaigns');
    setCampaigns(data.items || []);
  }, []);

  const loadSubmissions = React.useCallback(async (page = 1) => {
    const params = new URLSearchParams({
      status: String(status || 'pending'),
      q: String(q || ''),
      page: String(page || 1),
      perPage: '25',
    });
    if (source) params.set('source', source);
    const data = await adminFetch('/admin/gender-verifications/submissions?' + params.toString());
    setItems(data.items || []);
    setMeta(data.meta || { page: 1, lastPage: 1, total: 0 });
    if (data.stats) setStats(data.stats);
  }, [q, source, status]);

  const refresh = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      await loadDashboard();
      if (tab === 'campaigns') await loadCampaigns();
      if (tab === 'submissions') await loadSubmissions(meta.page || 1);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not load gender verification.');
    } finally {
      setLoading(false);
    }
  }, [loadCampaigns, loadDashboard, loadSubmissions, meta.page, tab]);

  React.useEffect(() => { void refresh(); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  const setField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const previewAudience = async () => {
    setBusy(true);
    setError('');
    try {
      const data = await adminFetch('/admin/gender-verifications/preview-audience', {
        method: 'POST',
        body: {
          audience: form.audience,
          targetMode: form.targetMode,
          onlineOnly: form.onlineOnly,
          activeOnly: form.activeOnly,
          allUnverified: form.allUnverified,
          memberIds: parseMemberIds(form.memberIdsText),
        },
      });
      setMatchCount(data.matchCount ?? 0);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not preview audience.');
    } finally {
      setBusy(false);
    }
  };

  const createCampaign = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const data = await adminFetch('/admin/gender-verifications/campaigns', {
        method: 'POST',
        body: {
          title: form.title,
          description: form.description,
          enabled: form.enabled,
          mandatory: form.mandatory,
          audience: form.audience,
          targetMode: form.targetMode,
          onlineOnly: form.onlineOnly,
          activeOnly: form.activeOnly,
          allUnverified: form.allUnverified,
          memberIds: parseMemberIds(form.memberIdsText),
          frequency: form.frequency,
          startsAt: form.startsAt || undefined,
          endsAt: form.endsAt || undefined,
        },
      });
      setNotice(`Campaign #${data.campaignId} created · ${data.created} requests · ${data.skipped} skipped`);
      setForm(emptyForm());
      setMatchCount(null);
      if (data.stats) setStats(data.stats);
      await loadCampaigns();
      setTab('campaigns');
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not create campaign.');
    } finally {
      setBusy(false);
    }
  };

  const toggleCampaign = async (row, enabled) => {
    setBusyId(row.id);
    setError('');
    try {
      await adminFetch(`/admin/gender-verifications/campaigns/${row.id}`, {
        method: 'PATCH',
        body: { enabled, status: enabled ? 'active' : 'cancelled' },
      });
      await loadCampaigns();
      await loadDashboard();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not update campaign.');
    } finally {
      setBusyId(null);
    }
  };

  const saveSettings = async (enabled) => {
    setBusy(true);
    setError('');
    try {
      const data = await adminFetch('/admin/gender-verifications/settings', {
        method: 'PUT',
        body: { adminInitiatedEnabled: enabled },
      });
      setSettings(data.settings || { adminInitiatedEnabled: enabled });
      setNotice(data.message || 'Settings saved.');
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not save settings.');
    } finally {
      setBusy(false);
    }
  };

  const review = async (id, decision) => {
    setBusyId(id);
    setError('');
    try {
      const data = await adminFetch(`/admin/gender-verifications/${id}/review`, {
        method: 'POST',
        body: {
          decision,
          reason: decision === 'rejected' ? (rejectReason[id] || 'Rejected by admin') : null,
        },
      });
      setNotice(data.message || 'Updated.');
      if (data.stats) setStats(data.stats);
      await loadSubmissions(meta.page || 1);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Review failed.');
    } finally {
      setBusyId(null);
    }
  };

  return jsx.jsxs('div', {
    className: 'page page-wide admin-page',
    children: [
      jsx.jsxs('div', { className: 'admin-page-head', children: [
        jsx.jsx('h1', { className: 'h2', children: 'Gender Verification Management' }),
        jsx.jsx('p', { className: 'help', children: 'One workflow for withdrawal and admin-initiated verification. Bank KYC stays separate.' }),
      ] }),
      jsx.jsx(ErrorBox, { message: error }),
      notice ? jsx.jsx('p', { className: 'admin-ok', children: notice }) : null,

      jsx.jsxs('div', { className: 'admin-filter-row', children: [
        ...[
          ['dashboard', 'Dashboard'],
          ['campaigns', 'Campaigns'],
          ['create', 'Start request'],
          ['submissions', 'Submissions'],
        ].map(([key, label]) => jsx.jsx('button', {
          type: 'button',
          className: `btn btn-soft${tab === key ? ' on' : ''}`,
          onClick: () => setTab(key),
          children: label,
        }, key)),
        jsx.jsx(Button, { variant: 'soft', onClick: () => void refresh(), children: 'Refresh' }),
      ] }),

      loading ? jsx.jsx(Loading, { label: 'Loading gender verification…' }) : null,

      !loading && tab === 'dashboard' && stats ? jsx.jsxs('div', {
        style: { display: 'grid', gap: 12 },
        children: [
          jsx.jsxs('div', {
            style: { display: 'flex', flexWrap: 'wrap', gap: 10 },
            children: [
              jsx.jsx(Stat, { label: 'Total members', value: stats.totalMembers }),
              jsx.jsx(Stat, { label: 'Verified men', value: stats.verifiedMen }),
              jsx.jsx(Stat, { label: 'Verified women', value: stats.verifiedWomen }),
              jsx.jsx(Stat, { label: 'Unverified', value: stats.unverified }),
              jsx.jsx(Stat, { label: 'Pending requests', value: stats.pendingRequests }),
              jsx.jsx(Stat, { label: 'Submitted videos', value: stats.submittedVideos }),
              jsx.jsx(Stat, { label: 'Approved', value: stats.approved }),
              jsx.jsx(Stat, { label: 'Rejected', value: stats.rejected }),
              jsx.jsx(Stat, { label: 'Online unverified', value: stats.onlineUnverified }),
            ],
          }),
          jsx.jsxs('section', {
            className: 'ac-panel',
            children: [
              jsx.jsx('h2', { className: 'h3', children: 'Admin-initiated verification' }),
              jsx.jsx('p', { className: 'help', children: 'Disable to stop new admin prompts without affecting withdrawal video requirements.' }),
              jsx.jsxs('div', { className: 'admin-row-actions', children: [
                jsx.jsx(Button, {
                  loading: busy,
                  onClick: () => void saveSettings(!settings.adminInitiatedEnabled),
                  children: settings.adminInitiatedEnabled ? 'Disable admin-initiated' : 'Enable admin-initiated',
                }),
                jsx.jsx('span', {
                  className: settings.adminInitiatedEnabled ? 'chip ok' : 'chip muted',
                  children: settings.adminInitiatedEnabled ? 'Enabled' : 'Disabled',
                }),
              ] }),
            ],
          }),
        ],
      }) : null,

      !loading && tab === 'campaigns' ? jsx.jsxs('div', {
        className: 'admin-table-wrap',
        children: [
          jsx.jsxs('table', {
            className: 'admin-table',
            children: [
              jsx.jsx('thead', {
                children: jsx.jsxs('tr', {
                  children: [
                    jsx.jsx('th', { children: 'Campaign' }),
                    jsx.jsx('th', { children: 'Audience' }),
                    jsx.jsx('th', { children: 'Target' }),
                    jsx.jsx('th', { children: 'Counts' }),
                    jsx.jsx('th', { children: 'Status' }),
                    jsx.jsx('th', { children: '' }),
                  ],
                }),
              }),
              jsx.jsx('tbody', {
                children: campaigns.length === 0
                  ? jsx.jsx('tr', { children: jsx.jsx('td', { colSpan: 6, children: jsx.jsx('span', { className: 'help', children: 'No campaigns yet.' }) }) })
                  : campaigns.map((row) => jsx.jsxs('tr', {
                    children: [
                      jsx.jsxs('td', {
                        children: [
                          jsx.jsx('strong', { children: row.title }),
                          jsx.jsxs('div', { className: 'help', children: ['#', row.id, row.mandatory ? ' · mandatory' : ' · optional'] }),
                        ],
                      }),
                      jsx.jsx('td', { children: row.audience }),
                      jsx.jsxs('td', {
                        children: [
                          row.targetMode,
                          row.onlineOnly ? ' · online' : '',
                          row.activeOnly ? ' · active' : '',
                        ],
                      }),
                      jsx.jsxs('td', {
                        children: [
                          `${row.counts?.pending || 0} pending / `,
                          `${row.counts?.submitted || 0} submitted / `,
                          `${row.counts?.approved || 0} approved`,
                        ],
                      }),
                      jsx.jsx('td', { children: jsx.jsx('span', { className: row.enabled ? 'chip ok' : 'chip muted', children: row.status }) }),
                      jsx.jsx('td', {
                        children: jsx.jsx(Button, {
                          variant: 'soft',
                          loading: busyId === row.id,
                          onClick: () => void toggleCampaign(row, !row.enabled),
                          children: row.enabled ? 'Deactivate' : 'Activate',
                        }),
                      }),
                    ],
                  }, row.id)),
              }),
            ],
          }),
        ],
      }) : null,

      !loading && tab === 'create' ? jsx.jsxs('section', {
        className: 'ac-panel',
        style: { display: 'grid', gap: 12, maxWidth: 720 },
        children: [
          jsx.jsx('h2', { className: 'h3', children: 'Start gender verification request' }),
          jsx.jsxs('label', { className: 'field', children: [
            jsx.jsx('span', { children: 'Title' }),
            jsx.jsx('input', { className: 'input', value: form.title, onChange: (e) => setField('title', e.target.value) }),
          ] }),
          jsx.jsxs('label', { className: 'field', children: [
            jsx.jsx('span', { children: 'Description' }),
            jsx.jsx('textarea', {
              className: 'input',
              rows: 3,
              value: form.description,
              onChange: (e) => setField('description', e.target.value),
            }),
          ] }),
          jsx.jsxs('div', { className: 'admin-filter-row', children: [
            jsx.jsxs('label', { className: 'field', children: [
              jsx.jsx('span', { children: 'Audience' }),
              jsx.jsx('select', {
                className: 'input',
                value: form.audience,
                onChange: (e) => setField('audience', e.target.value),
                children: AUDIENCE.map((item) => jsx.jsx('option', { value: item.key, children: item.label }, item.key)),
              }),
            ] }),
            jsx.jsxs('label', { className: 'field', children: [
              jsx.jsx('span', { children: 'Verification status target' }),
              jsx.jsx('select', {
                className: 'input',
                value: form.targetMode,
                onChange: (e) => setField('targetMode', e.target.value),
                children: TARGET_MODE.map((item) => jsx.jsx('option', { value: item.key, children: item.label }, item.key)),
              }),
            ] }),
            jsx.jsxs('label', { className: 'field', children: [
              jsx.jsx('span', { children: 'Frequency' }),
              jsx.jsx('select', {
                className: 'input',
                value: form.frequency,
                onChange: (e) => setField('frequency', e.target.value),
                children: [
                  jsx.jsx('option', { value: 'until_action', children: 'Until completed' }),
                  jsx.jsx('option', { value: 'once', children: 'Once' }),
                  jsx.jsx('option', { value: 'every_open', children: 'Every app open' }),
                ],
              }),
            ] }),
          ] }),
          jsx.jsxs('div', { className: 'admin-filter-row', children: [
            jsx.jsxs('label', { children: [
              jsx.jsx('input', { type: 'checkbox', checked: form.mandatory, onChange: (e) => setField('mandatory', e.target.checked) }),
              ' Mandatory',
            ] }),
            jsx.jsxs('label', { children: [
              jsx.jsx('input', { type: 'checkbox', checked: form.onlineOnly, onChange: (e) => setField('onlineOnly', e.target.checked) }),
              ' Currently online',
            ] }),
            jsx.jsxs('label', { children: [
              jsx.jsx('input', { type: 'checkbox', checked: form.activeOnly, onChange: (e) => setField('activeOnly', e.target.checked) }),
              ' Actively using app (15 min)',
            ] }),
            jsx.jsxs('label', { children: [
              jsx.jsx('input', {
                type: 'checkbox',
                checked: form.allUnverified,
                onChange: (e) => setField('allUnverified', e.target.checked),
              }),
              ' All matching members (ignore ID list)',
            ] }),
          ] }),
          jsx.jsxs('label', { className: 'field', children: [
            jsx.jsx('span', { children: 'Specific member IDs (optional)' }),
            jsx.jsx('textarea', {
              className: 'input',
              rows: 2,
              placeholder: '101, 205, 308',
              value: form.memberIdsText,
              onChange: (e) => setField('memberIdsText', e.target.value),
              disabled: form.allUnverified,
            }),
          ] }),
          jsx.jsxs('div', { className: 'admin-filter-row', children: [
            jsx.jsxs('label', { className: 'field', children: [
              jsx.jsx('span', { children: 'Starts at (optional)' }),
              jsx.jsx('input', {
                className: 'input',
                type: 'datetime-local',
                value: form.startsAt,
                onChange: (e) => setField('startsAt', e.target.value),
              }),
            ] }),
            jsx.jsxs('label', { className: 'field', children: [
              jsx.jsx('span', { children: 'Ends at (optional)' }),
              jsx.jsx('input', {
                className: 'input',
                type: 'datetime-local',
                value: form.endsAt,
                onChange: (e) => setField('endsAt', e.target.value),
              }),
            ] }),
          ] }),
          jsx.jsxs('div', { className: 'admin-row-actions', children: [
            jsx.jsx(Button, { variant: 'soft', loading: busy, onClick: () => void previewAudience(), children: 'Preview audience' }),
            matchCount != null ? jsx.jsxs('span', { className: 'help', children: [matchCount, ' members match'] }) : null,
            jsx.jsx(Button, { loading: busy, onClick: () => void createCampaign(), children: 'Activate now' }),
          ] }),
        ],
      }) : null,

      !loading && tab === 'submissions' ? jsx.jsxs('div', {
        style: { display: 'grid', gap: 12 },
        children: [
          jsx.jsxs('div', { className: 'admin-filter-row', children: [
            ...['pending', 'approved', 'rejected', 'all'].map((key) => jsx.jsx('button', {
              type: 'button',
              className: `btn btn-soft${status === key ? ' on' : ''}`,
              onClick: () => setStatus(key),
              children: key,
            }, key)),
            jsx.jsx('select', {
              className: 'input',
              value: source,
              onChange: (e) => setSource(e.target.value),
              children: SOURCE_FILTER.map((item) => jsx.jsx('option', { value: item.key, children: item.label }, item.key || 'all')),
            }),
            jsx.jsx('input', {
              className: 'input',
              placeholder: 'Search member id, name, email…',
              value: q,
              onChange: (e) => setQ(e.target.value),
              style: { minWidth: 220 },
            }),
            jsx.jsx(Button, { variant: 'soft', onClick: () => void loadSubmissions(1), children: 'Search' }),
          ] }),
          items.length === 0 ? jsx.jsx('p', { className: 'muted', children: 'No verification videos in this filter.' }) : null,
          items.map((row) => jsx.jsxs('section', {
            className: 'ac-panel',
            style: { marginBottom: 12, display: 'grid', gap: 10 },
            children: [
              jsx.jsxs('div', { className: 'admin-row-actions', style: { justifyContent: 'space-between' }, children: [
                jsx.jsxs('div', {
                  children: [
                    jsx.jsxs('strong', { children: [row.member?.name || 'Member', ' #', row.member?.id] }),
                    jsx.jsxs('div', { className: 'help', children: [
                      row.member?.gender || '—',
                      ' · ',
                      row.sourceLabel || row.source,
                      ' · ',
                      row.submittedAt || '',
                    ] }),
                  ],
                }),
                jsx.jsx('span', {
                  className: row.status === 'approved' ? 'chip ok' : row.status === 'rejected' ? 'chip danger' : 'chip warn',
                  children: row.status,
                }),
              ] }),
              row.digits ? jsx.jsxs('p', { className: 'help', children: ['Digits: ', Array.isArray(row.digits) ? row.digits.join(' ') : String(row.digits)] }) : null,
              row.videoUrl ? jsx.jsx('video', {
                src: row.videoUrl,
                controls: true,
                playsInline: true,
                style: { width: 'min(100%, 360px)', borderRadius: 12, background: '#111' },
              }) : null,
              row.rejectReason ? jsx.jsxs('p', { className: 'help', children: ['Reason: ', row.rejectReason] }) : null,
              row.reviewedBy ? jsx.jsxs('p', { className: 'help', children: ['Reviewed by ', row.reviewedBy, row.reviewedAt ? ` · ${row.reviewedAt}` : ''] }) : null,
              row.status === 'pending' ? jsx.jsxs('div', { className: 'admin-row-actions', children: [
                jsx.jsx(Button, {
                  loading: busyId === row.id,
                  onClick: () => void review(row.id, 'approved'),
                  children: 'Approve',
                }),
                jsx.jsx('input', {
                  className: 'input',
                  placeholder: 'Rejection reason',
                  value: rejectReason[row.id] || '',
                  onChange: (e) => setRejectReason((prev) => ({ ...prev, [row.id]: e.target.value })),
                  style: { minWidth: 200 },
                }),
                jsx.jsx(Button, {
                  variant: 'soft',
                  loading: busyId === row.id,
                  onClick: () => void review(row.id, 'rejected'),
                  children: 'Reject',
                }),
              ] }) : null,
            ],
          }, row.id)),
          jsx.jsxs('div', { className: 'admin-row-actions', children: [
            jsx.jsx(Button, {
              variant: 'soft',
              disabled: (meta.page || 1) <= 1,
              onClick: () => void loadSubmissions((meta.page || 1) - 1),
              children: 'Previous',
            }),
            jsx.jsxs('span', { className: 'help', children: ['Page ', meta.page || 1, ' / ', meta.lastPage || 1, ' · ', meta.total || 0, ' total'] }),
            jsx.jsx(Button, {
              variant: 'soft',
              disabled: (meta.page || 1) >= (meta.lastPage || 1),
              onClick: () => void loadSubmissions((meta.page || 1) + 1),
              children: 'Next',
            }),
          ] }),
        ],
      }) : null,
    ],
  });
}
