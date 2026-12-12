import { withdrawalAdminApi, $ as loadModule, Z as reactModule, K as Link } from './index-ixoya-no-otp-20261125.js?v=20261211-chat-exact';

const { createElement: h, useState, useEffect, useRef } = loadModule(reactModule(), 1);
const base = '/admin/support-chat';
const api = (path, options) => withdrawalAdminApi(base + path, options);
const statuses = ['new', 'pending', 'in_progress', 'awaiting_user', 'not_responding', 'solved', 'closed', 'reopened'];
const categories = ['Account & Login', 'Gender Verification', 'Wallet & Recharge', 'Earnings & Withdrawals', 'Audio & Video Calls', 'Chat & Messaging', 'Referral Rewards', 'Privacy & Safety', 'Report or Block User', 'Technical Issues', 'Other'];
const priorities = ['low', 'normal', 'high', 'urgent'];
const label = value => ({ in_progress: 'In Progress', awaiting_user: 'Awaiting User Response', not_responding: 'User Not Responding' })[value] ?? String(value ?? '').replace(/^./, first => first.toUpperCase());
const date = value => value ? new Date(value).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '?';
const time = seconds => seconds == null ? 'No data yet' : seconds < 60 ? seconds + ' s' : Math.round(seconds / 60) + ' min';
const select = (name, value, values, change, empty) => h('select', { 'aria-label': name, value: value ?? '', onChange: event => change(event.target.value) },
  empty && h('option', { value: '' }, empty), values.map(item => h('option', { key: item, value: item }, label(item))));
const button = (title, click, props = {}) => h('button', { type: 'button', onClick: click, ...props }, title);
const field = (name, element) => h('label', { className: 'sc-field', key: name }, h('span', null, name), element);
const getId = () => crypto.randomUUID();

function PrivateAttachment({ message }) {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const current = useRef({ mounted: true, url: '' });
  useEffect(() => {
    current.current.mounted = true;
    return () => {
      current.current.mounted = false;
      if (current.current.url) URL.revokeObjectURL(current.current.url);
    };
  }, []);
  if (url) return message.kind === 'voice' ? h('audio', { controls: true, src: url }) : h('a', { href: url, target: '_blank', rel: 'noreferrer' }, h('img', { src: url, alt: 'Support attachment' }));
  return button(loading ? 'Loading…' : error ? 'Retry attachment' : message.kind === 'voice' ? 'Open voice note' : 'View photo', async () => {
    setLoading(true);
    setError(false);
    try {
      const blob = await withdrawalAdminApi(message.attachment, { responseType: 'blob' });
      if (current.current.mounted) {
        current.current.url = URL.createObjectURL(blob);
        setUrl(current.current.url);
      }
    } catch { if (current.current.mounted) setError(true); }
    finally { if (current.current.mounted) setLoading(false); }
  }, { disabled: loading });
}

function SupportSettings({ initial, saved, close, fail }) {
  const [settings, setSettings] = useState(initial);
  const [templates, setTemplates] = useState(initial.quickReplies.join('\n'));
  const [operators, setOperators] = useState(initial.allowedAdmins.join('\n'));
  const [saving, setSaving] = useState(false);
  const update = (key, value) => setSettings(current => ({ ...current, [key]: value }));
  const input = (key, title, type = 'text') => field(title, h('input', {
    type, value: settings[key], onChange: event => update(key, type === 'number' ? Number(event.target.value) : event.target.value),
  }));
  const check = (key, title) => field(title, h('input', { type: 'checkbox', checked: settings[key], onChange: event => update(key, event.target.checked) }));
  const toggle = (key, value, title) => field(title, h('input', {
    type: 'checkbox', checked: settings[key].includes(value),
    onChange: event => update(key, event.target.checked ? [...settings[key], value] : settings[key].filter(item => item !== value)),
  }));
  return h('form', { className: 'sc-settings', onSubmit: async event => {
    event.preventDefault();
    setSaving(true);
    try {
      const lines = value => value.split('\n').map(line => line.trim()).filter(Boolean);
      const result = await api('/settings', { method: 'PUT', body: { ...settings, quickReplies: lines(templates), allowedAdmins: lines(operators) } });
      saved(result.settings);
    } catch (error) { fail(error); }
    finally { setSaving(false); }
  } },
  h('h2', null, 'Support settings'),
  check('enabled', 'Enable member support chat'), input('name', 'Display name'),
  field('Icon', select('Icon', settings.icon, ['headset', 'chatbubbles', 'help-circle'], value => update('icon', value))),
  field('Welcome message', h('textarea', { value: settings.welcome, onChange: event => update('welcome', event.target.value) })),
  field('Availability', select('Availability', settings.availability, ['when_staff_online', 'working_hours', 'offline'], value => update('availability', value))),
  h('div', { className: 'sc-settings-checks' }, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, index) => toggle('workDays', index + 1, day))),
  input('workStart', 'Start time (IST)', 'time'), input('workEnd', 'End time (IST)', 'time'),
  field('Offline reply', h('textarea', { value: settings.offlineReply, onChange: event => update('offlineReply', event.target.value) })),
  field('Quick replies (one per line)', h('textarea', { value: templates, onChange: event => setTemplates(event.target.value) })),
  field('Authorized admin emails (one per line)', h('textarea', { value: operators, onChange: event => setOperators(event.target.value) })),
  toggle('attachments', 'image', 'Allow photos and screenshots'), toggle('attachments', 'voice', 'Allow voice notes'),
  input('maxAttachmentMb', 'Attachment limit (MB)', 'number'),
  check('autoInactivity', 'Mark unanswered chats automatically'), input('inactivityHours', 'Inactivity threshold (hours)', 'number'),
  input('retentionDays', 'Retention after resolution (days)', 'number'),
  check('pushReplies', 'Notify members of replies'), check('pushStatuses', 'Notify members of status changes'),
  h('div', { className: 'sc-actions' }, h('button', { disabled: saving }, saving ? 'Saving…' : 'Save settings'), button('Cancel', close)));
}

function Thread({ id, refresh, fail }) {
  const [result, setResult] = useState(null);
  const [draft, setDraft] = useState('');
  const [note, setNote] = useState(false);
  const [file, setFile] = useState(null);
  const [recording, setRecording] = useState(false);
  const [saving, setSaving] = useState(false);
  const [older, setOlder] = useState(false);
  const media = useRef(null);
  const active = useRef(false);
  const read = useRef(0);
  const latest = useRef(0);
  const typingAt = useRef(0);
  const requestId = useRef('');
  const scroll = useRef(null);
  const poll = useRef(null);
  const path = '/threads/' + id;

  useEffect(() => {
    active.current = true;
    let running = false;
    async function load() {
      if (running || !active.current || document.hidden) return;
      running = true;
      try {
        const after = latest.current;
        const data = await api(path + (after ? '?after=' + after : ''));
        if (!active.current) return;
        const newId = data.messages.at(-1)?.id ?? 0;
        latest.current = Math.max(latest.current, newId);
        if (!after) setOlder(data.hasOlder);
        const stick = !scroll.current || scroll.current.scrollHeight - scroll.current.scrollTop - scroll.current.clientHeight < 100;
        setResult(current => ({ ...current, ...data, messages: [...(current?.messages ?? []), ...data.messages.filter(message => !current?.messages.some(prior => prior.id === message.id))] }));
        if (stick && newId) requestAnimationFrame(() => { if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight; });
        if (data.thread.unread && latest.current > read.current) {
          const through = latest.current;
          await api(path + '/read', { method: 'POST', body: { through } });
          read.current = through;
          window.dispatchEvent(new Event('ixoya:support-read'));
          refresh();
        }
      } catch (error) { if (active.current) fail(error); }
      finally { running = false; }
    }
    poll.current = load;
    void load();
    const timer = setInterval(load, 4000);
    return () => {
      active.current = false;
      clearInterval(timer);
      const recorder = media.current;
      if (recorder?.state === 'recording') recorder.stop();
      recorder?.stream.getTracks().forEach(track => track.stop());
    };
  }, [id]);

  async function send(event) {
    event.preventDefault();
    if (saving || recording || (!draft.trim() && !file)) return;
    setSaving(true);
    try {
      requestId.current ||= getId();
      let body = { text: draft.trim(), requestId: requestId.current, internal: note };
      if (file && !note) {
        body = new FormData();
        body.append('text', draft.trim());
        body.append('requestId', requestId.current);
        body.append('kind', file.type.startsWith('image/') ? 'image' : 'voice');
        body.append('file', file);
      }
      await api(path + '/messages', { method: 'POST', body });
      if (!active.current) return;
      setDraft('');
      setFile(null);
      requestId.current = '';
      await poll.current();
      requestAnimationFrame(() => { if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight; });
      refresh();
    } catch (error) { fail(error); }
    finally { if (active.current) setSaving(false); }
  }

  async function record() {
    if (recording) { media.current?.stop(); return; }
    setRecording(true);
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) { stream.getTracks().forEach(track => track.stop()); return; }
      const recorder = new MediaRecorder(stream);
      media.current = recorder;
      const chunks = [];
      const timer = setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, 60_000);
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        clearTimeout(timer);
        stream.getTracks().forEach(track => track.stop());
        if (!active.current) return;
        const mime = recorder.mimeType.split(';')[0] || 'audio/webm';
        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
        if (chunks.length) setFile(new File(chunks, 'voice.' + ext, { type: mime }));
        requestId.current = '';
        setRecording(false);
      };
      recorder.start();
    } catch (error) {
      stream?.getTracks().forEach(track => track.stop());
      setRecording(false);
      fail(error);
    }
  }

  async function patch(data) {
    try { await api(path, { method: 'PATCH', body: data }); await poll.current(); refresh(); }
    catch (error) { fail(error); }
  }

  if (!result) return h('section', { className: 'sc-card' }, 'Loading conversation…');
  const { thread, member, messages, userReadId, quickReplies, operators, typing } = result;
  return h('div', { className: 'sc-detail' },
    h('section', { className: 'sc-card sc-conversation', 'aria-label': 'Conversation' },
      h('header', { className: 'sc-thread-header' }, h('h2', null, thread.name), h('span', { className: 'sc-chip', 'data-status': thread.status }, label(thread.status)), h('span', { className: 'sc-presence', 'data-online': thread.online }, thread.online ? 'Online' : 'Offline')),
      h('div', { className: 'sc-history', ref: scroll, role: 'log', 'aria-live': 'polite' },
        older && button('Load earlier messages', async () => {
          try {
            const earlier = await api(path + '?before=' + messages[0].id);
            setOlder(earlier.hasOlder);
            setResult(current => ({ ...current, messages: [...earlier.messages.filter(message => !current.messages.some(prior => prior.id === message.id)), ...current.messages] }));
          } catch (error) { fail(error); }
        }),
        messages.map(message => h('article', { key: message.id, className: 'sc-message sc-' + message.author + (message.internal ? ' sc-internal' : '') },
          h('small', null, message.internal ? 'Internal · ' + (message.actor || 'System') : message.author === 'user' ? thread.name : message.actor || 'Ixoya Support'),
          message.text && h('div', null, message.text),
          message.attachment && h(PrivateAttachment, { message }),
          h('small', null, date(message.createdAt), message.author === 'admin' && !message.internal ? message.id <= userReadId ? ' · Read' : ' · Sent' : ''))),
        typing && h('small', null, thread.name, ' is typing…')),
      h('form', { className: 'sc-compose', onSubmit: send },
        h('div', { className: 'sc-actions' },
          button('Reply', () => { setNote(false); requestId.current = ''; }, { 'aria-pressed': !note, disabled: saving || recording }),
          button('Internal note', () => { setNote(true); setFile(null); requestId.current = ''; }, { 'aria-pressed': note, disabled: saving || recording }),
          !note && quickReplies?.length > 0 && select('Quick replies', '', quickReplies, value => { if (value) setDraft(value); requestId.current = ''; }, 'Quick replies')),
        h('textarea', { 'aria-label': note ? 'Internal note' : 'Reply to member', placeholder: note ? 'Visible to support staff only' : 'Reply to member', value: draft, maxLength: 5000, disabled: saving, onChange: event => {
          setDraft(event.target.value);
          requestId.current = '';
          if (!note && event.target.value.trim() && Date.now() - typingAt.current > 5000) {
            typingAt.current = Date.now();
            void api(path + '/typing', { method: 'POST' }).catch(() => {});
          }
        } }),
        h('div', { className: 'sc-actions' },
          !note && h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,audio/*', 'aria-label': 'Attach photo or voice note', key: file ? 'file-selected' : 'file-empty', disabled: saving || recording,
            onChange: event => { setFile(event.target.files[0] ?? null); requestId.current = ''; } }),
          !note && typeof MediaRecorder !== 'undefined' && button(recording ? 'Stop recording' : 'Record voice', record, { disabled: saving }),
          file && button('Remove ' + file.name, () => { setFile(null); requestId.current = ''; }, { disabled: saving }),
          h('button', { type: 'submit', disabled: saving || recording || (!draft.trim() && !file) }, saving ? 'Sending…' : note ? 'Save note' : 'Send reply')))),
    h('aside', { className: 'sc-card sc-member' },
      h('h2', null, 'Member details'),
      thread.photo && h('img', { className: 'sc-avatar', src: typeof thread.photo === 'string' ? thread.photo : thread.photo.url, alt: '' }),
      h(Link, { to: '/admin/members/' + thread.userId }, thread.name + ' · #' + thread.userId),
      h('dl', null, Object.entries({
        Email: member?.email, Phone: member?.phone, Gender: member?.gender, Status: member?.status,
        Verification: member?.verified ? 'Verified' : 'Unverified', Joined: date(member?.joinedAt), 'Last active': date(member?.activeAt),
        'Previous support tickets': member?.legacyTickets, ...(member?.finance ? {
          'Wallet credits': member.finance.balance, 'Recharges (INR)': member.finance.recharges,
          'Spending (credits)': member.finance.spending, 'Paid withdrawals (INR)': member.finance.withdrawalsPaid,
        } : {}),
      }).map(([key, value]) => h('div', { key }, h('dt', null, key), h('dd', null, value ?? '—')))),
      field('Status', select('Status', thread.status, statuses, value => patch({ status: value }))),
      field('Priority', select('Priority', thread.priority, priorities, value => patch({ priority: value }))),
      field('Category', select('Category', thread.category, categories, value => patch({ category: value || null }), 'Uncategorized')),
      field('Assigned operator', select('Assigned operator', thread.assigned, operators ?? [], value => patch({ assigned: value || null }), 'Unassigned'))));
}

export function AdminSupportChatDashboard() {
  const [overview, setOverview] = useState(null);
  const [listing, setListing] = useState(null);
  const [filters, setFilters] = useState({ sort: 'latest' });
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [settings, setSettings] = useState(null);
  const [canManage, setCanManage] = useState(false);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = () => setRefreshKey(value => value + 1);
  const fail = failure => setError(failure?.message || 'Unable to complete the support request.');
  const filter = (name, value) => { setPage(1); setFilters(current => ({ ...current, [name]: value })); };

  useEffect(() => {
    const timer = setTimeout(() => filter('q', query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    let active = true;
    api('/settings').then(() => { if (active) setCanManage(true); }).catch(() => {});
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    let running = false;
    async function load() {
      if (running || document.hidden) return;
      running = true;
      const parameters = new URLSearchParams({ page: String(page) });
      Object.entries(filters).forEach(([key, value]) => { if (value) parameters.set(key, value); });
      try {
        const [stats, rows] = await Promise.all([api('/overview'), api('/threads?' + parameters)]);
        if (!active) return;
        setOverview(stats);
        setListing(rows);
      } catch (failure) { if (active) fail(failure); }
      finally { running = false; }
    }
    void load();
    const timer = setInterval(load, 15000);
    return () => { active = false; clearInterval(timer); };
  }, [filters, page, refreshKey]);

  const picker = (key, title, options, empty) => select(title, filters[key] ?? '', options, value => filter(key, value), empty);
  return h('main', { className: 'sc-page sc-admin-support' },
    h('header', { className: 'sc-top' }, h('div', null, h('h1', null, 'Inbox'), overview && h('span', { className: 'sc-chip sc-presence', 'data-online': overview.online }, overview.online ? 'Support online' : 'Support offline')),
      canManage && button('Support settings', async () => {
        try { setSettings((await api('/settings')).settings); } catch (failure) { fail(failure); }
      })),
    error && h('div', { className: 'sc-error', role: 'alert' }, error, ' ', button('Dismiss', () => setError(''))),
    settings ? h(SupportSettings, { initial: settings, saved: () => { setSettings(null); refresh(); }, close: () => setSettings(null), fail }) : h('div', null,
      overview && h('div', { className: 'sc-metrics' },
        [['Today', overview.today], ['Unread', overview.unread], ['Unread chats', overview.unreadThreads],
          ['Average response', time(overview.averageFirstResponseSeconds)], ['Average resolution', time(overview.averageResolutionSeconds)]]
          .map(([title, value]) => h('div', { className: 'sc-card', key: title }, h('small', null, title), h('strong', null, value)))),
      h('div', { className: 'sc-statuses' }, button('All', () => filter('status', ''), { 'aria-pressed': !filters.status }),
        button('Unread' + (overview?.unreadThreads ? ' (' + overview.unreadThreads + ')' : ''), () => filter('status', 'unread'), { 'aria-pressed': filters.status === 'unread' }),
        statuses.map(status => button(label(status) + (overview?.counts[status] ? ' (' + overview.counts[status] + ')' : ''), () => filter('status', status), { key: status, 'aria-pressed': filters.status === status }))),
      h('div', { className: 'sc-filters' },
        h('input', { 'aria-label': 'Search members', placeholder: 'Name, email, phone, or ID', value: query, onChange: event => setQuery(event.target.value) }),
        picker('category', 'Category', categories, 'All categories'), picker('priority', 'Priority', priorities, 'All priorities'),
        picker('gender', 'Gender', ['Man', 'Woman'], 'Any gender'), picker('online', 'Online', ['yes', 'no'], 'Any availability'),
        picker('sort', 'Sort', ['latest', 'oldest', 'priority', 'unread']),
        h('input', { type: 'email', placeholder: 'Assigned operator email', 'aria-label': 'Assigned operator email', onBlur: event => { if (event.target.validity.valid) filter('assigned', event.target.value); } }),
        h('input', { type: 'date', 'aria-label': 'From date', value: filters.from || '', onChange: event => filter('from', event.target.value) }),
        h('input', { type: 'date', 'aria-label': 'To date', min: filters.from, value: filters.to || '', onChange: event => filter('to', event.target.value) })),
      h('div', { className: 'sc-layout' },
        h('section', { className: 'sc-card sc-inbox', 'aria-label': 'Support conversations' },
          h('h2', null, 'Conversations'),
          !listing ? h('p', null, error ? 'Inbox unavailable.' : 'Loading inbox…') : !listing.data.length ? h('p', null, 'No conversations match these filters.') : listing.data.map(row =>
            button(h('span', null, h('strong', null, row.name), row.unread > 0 && h('b', { className: 'sc-chip' }, row.unread),
              h('small', null, label(row.status), ' · ', label(row.priority)), h('span', { className: 'sc-preview' }, row.preview), h('small', null, date(row.lastMessageAt))),
            () => setSelected(row.id), { key: row.id, 'aria-pressed': selected === row.id })),
          listing && (page > 1 || listing.next_page_url) && h('div', { className: 'sc-actions sc-pagination' },
            button('Previous', () => setPage(value => value - 1), { disabled: page === 1 }),
            button('Next', () => setPage(value => value + 1), { disabled: !listing.next_page_url }))),
        selected ? h(Thread, { id: selected, key: selected, refresh, fail }) : h('section', { className: 'sc-card sc-placeholder' }, 'Select a conversation to reply or review its history.'))));
}
