import {
  withdrawalAdminApi, $ as loadModule, G as jsxModule, Z as reactModule,
} from './index-ixoya-no-otp-20261125.js?v=20261211-admin-boot';

const React = loadModule(reactModule(), 1);
const jsx = jsxModule();
const endpoint = '/admin/discovery-catalog';
const retiredName = /^(real meet|real_meet)$/i;

function catalogError(cause) {
  return cause.status === 0
    ? 'Could not connect to the Discovery settings API. Check your connection and try again.'
    : cause.message;
}

const sections = [
  { key: 'interests', title: 'Interests', addLabel: 'Add interest', limit: 100, labelLimit: 60 },
  { key: 'tabs', title: 'User listing tabs', addLabel: 'Add listing tab', limit: 30, labelLimit: 40 },
];
const rankingFields = {
  language: 'Language weight', interest: 'Interest weight', age: 'Age weight',
  communication: 'Communication weight', online: 'Online priority', recent: 'Recently active priority',
  new: 'New member priority', verified: 'Verified profile priority',
  verificationScore: 'Verification score weight (per score point)',
  initial: 'Initial profiles',
  batch: 'Profiles per batch', rotation: 'Rotation interval in hours (0 disables rotation)',
};

export function AdminDiscoveryCatalog() {
  const [settings, setSettings] = React.useState(null);
  const [catalog, setCatalog] = React.useState(null);
  const [ranking, setRanking] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState('');
  const [error, setError] = React.useState('');
  const draftNumber = React.useRef(0);

  const load = React.useCallback(async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await withdrawalAdminApi(endpoint);
      setSettings(response);
      setCatalog(response.catalog);
      setRanking(response.ranking);
    } catch (cause) {
      setError(catalogError(cause));
    } finally {
      setBusy(false);
    }
  }, []);

  React.useEffect(() => { void load(); }, [load]);

  function update(group, key, changes) {
    setNotice('');
    setCatalog(current => ({
      ...current,
      [group]: current[group].map(row => row.key === key ? { ...row, ...changes } : row),
    }));
  }

  function add(group) {
    const key = 'custom_' + Date.now().toString(36) + '_' + draftNumber.current++;
    const extra = group === 'tabs' ? { group: 'all', interest: '' } : {};
    setNotice('');
    setCatalog(current => ({
      ...current,
      [group]: [...current[group], { key, label: '', draft: true, ...extra }],
    }));
  }

  function removeDraft(group, key) {
    setCatalog(current => ({
      ...current,
      [group]: current[group].filter(row => row.key !== key),
      ...(group === 'interests' && {
        tabs: current.tabs.map(tab => tab.interest === key ? { ...tab, interest: '' } : tab),
      }),
    }));
  }

  async function save(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    if ([...catalog.interests, ...catalog.tabs].some(row =>
      retiredName.test(row.label.trim()) || retiredName.test(row.key.trim()),
    )) {
      setError('Real Meet has been retired. Rename or remove the draft to save your other changes.');
      return;
    }
    setBusy(true);
    const interestKeys = new Map(catalog.interests.map(row => [row.key, row.draft ? row.label.trim() : row.key]));
    try {
      const response = await withdrawalAdminApi(endpoint, {
        method: 'PUT',
        body: {
          ranking,
          interests: catalog.interests.map(({ key, label }) => ({ key: interestKeys.get(key), label })),
          sorts: catalog.sorts.map(({ key, label, strategy }) => ({ key, label, strategy })),
          tabs: catalog.tabs.map(({ key, label, group, interest }) => ({
            key, label, group, interest: interestKeys.get(interest) ?? null,
          })),
        },
      });
      setSettings(response);
      setCatalog(response.catalog);
      setRanking(response.ranking);
      setNotice('Discovery settings saved.');
    } catch (cause) {
      setError(catalogError(cause));
    } finally {
      setBusy(false);
    }
  }

  function renderBehavior(group, row) {
    if (group === 'interests') return null;
    return jsx.jsxs(React.Fragment, { children: [
      jsx.jsxs('label', { children: ['Member group', jsx.jsx('select', {
        className: 'ix-control', value: row.group,
        onChange: event => update(group, row.key, { group: event.target.value }),
        children: Object.entries(settings.tabGroups).map(([key, label]) =>
          jsx.jsx('option', { value: key, children: label }, key)),
      })] }),
      jsx.jsxs('label', { children: ['Interest filter', jsx.jsxs('select', {
        className: 'ix-control', value: row.interest ?? '',
        onChange: event => update(group, row.key, { interest: event.target.value }),
        children: [
          jsx.jsx('option', { value: '', children: 'Any interest' }),
          ...catalog.interests.filter(interest => interest.label.trim()).map(interest =>
            jsx.jsx('option', { value: interest.key, children: interest.label }, interest.key)),
        ],
      })] }),
    ] });
  }

  const dirty = catalog !== settings?.catalog || ranking !== settings?.ranking;
  return jsx.jsxs('div', { className: 'page page-wide admin-page ix-discovery-settings', children: [
    jsx.jsx('h1', { children: 'Discovery settings' }),
    !catalog && error && jsx.jsx('p', { role: 'alert', className: 'admin-error', children: error }),
    catalog ? jsx.jsxs('form', { onSubmit: save, children: [
      ranking && jsx.jsxs('fieldset', { className: 'ix-panel', disabled: busy, children: [
        jsx.jsx('legend', { children: 'Matchmaking and recommendations' }),
        jsx.jsx('div', { className: 'ix-discovery-grid', children: Object.entries(rankingFields).map(([key, label]) =>
          jsx.jsxs('label', { children: [label, jsx.jsx('input', {
            type: 'number', className: 'ix-control', required: true, step: 1,
            min: ['initial', 'batch'].includes(key) ? 1 : 0,
            max: key === 'rotation' ? 168 : ['initial', 'batch'].includes(key) ? 80 : 1000,
            value: ranking[key], onChange: event => setRanking(current => ({ ...current, [key]: Number(event.target.value) })),
          })] }, key)) }),
        jsx.jsxs('label', { children: [jsx.jsx('input', {
          type: 'checkbox', checked: ranking.fallback,
          onChange: event => setRanking(current => ({ ...current, fallback: event.target.checked })),
        }), ' Show eligible members outside preferred languages'] }),
      ] }),
      jsx.jsx('div', { className: 'ix-discovery-grid', children: sections.map(section =>
        jsx.jsxs('fieldset', { className: 'ix-panel', disabled: busy, children: [
          jsx.jsx('legend', { children: section.title }),
          ...catalog[section.key].map(row => jsx.jsxs('div', { className: 'ix-discovery-row', children: [
            jsx.jsxs('label', { children: ['Display text', jsx.jsx('input', {
              className: 'ix-control', value: row.label, maxLength: section.labelLimit, required: true,
              onChange: event => update(section.key, row.key, { label: event.target.value }),
            })] }),
            renderBehavior(section.key, row),
            row.draft && jsx.jsx('button', { type: 'button', className: 'ix-button',
              onClick: () => removeDraft(section.key, row.key), children: 'Remove draft' }),
          ] }, row.key)),
          jsx.jsx('button', { type: 'button', className: 'ix-button',
            disabled: catalog[section.key].length >= section.limit,
            onClick: () => add(section.key), children: section.addLabel }),
        ] }, section.key),
      ) }),
      jsx.jsxs('div', { className: 'admin-sticky-save', children: [
        error && jsx.jsx('span', { role: 'alert', className: 'admin-error', children: error }),
        notice && jsx.jsx('span', { role: 'status', className: 'admin-ok', children: notice }),
        jsx.jsx('button', {
          type: 'submit', className: 'ix-button ix-primary', disabled: busy || !dirty, children: 'Save discovery settings',
        }),
      ] }),
    ] }) : busy || !error ? jsx.jsx('p', { role: 'status', children: 'Loading discovery settings…' })
      : jsx.jsx('button', { className: 'ix-button', onClick: load, children: 'Retry' }),
  ] });
}
