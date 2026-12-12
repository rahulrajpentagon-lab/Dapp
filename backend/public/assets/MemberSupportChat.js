import { $ as loadModule, Z as reactModule, K as Link, Y as useParams, z as api, B as token, H as apiBase } from './index-ixoya-no-otp-20261125.js?v=20261211-chat-exact';

const { createElement: h, useState, useEffect, useRef } = loadModule(reactModule(), 1);
const base = '/support/chat';
const request = (path, options) => api(base + path, options);
const isVisible = () => !document.hidden;
const format = timestamp => timestamp ? new Date(timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
const button = (text, click, props) => h('button', { type: 'button', onClick: click, ...props }, text);

function Media({ message }) {
  const [url, setUrl] = useState('');
  const [state, setState] = useState('');
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const abort = useRef(null);
  useEffect(() => () => abort.current?.abort(), []);
  if (url) return message.kind === 'voice' ? h('audio', { src: url, controls: true }) :
    h('a', { href: url, target: '_blank', rel: 'noreferrer' }, h('img', { src: url, alt: 'Support chat photo' }));
  return button(state === 'loading' ? 'Opening…' : state === 'error' ? 'Retry attachment' : message.kind === 'voice' ? 'Open voice note' : 'View photo', async () => {
    if (abort.current) return;
    const controller = new AbortController();
    abort.current = controller;
    setState('loading');
    try {
      const response = await fetch(apiBase + message.attachment, {
        headers: { Authorization: 'Bearer ' + token() }, cache: 'no-store', signal: controller.signal,
      });
      if (!response.ok) throw new Error('Attachment unavailable');
      const data = await response.blob();
      if (!controller.signal.aborted) setUrl(URL.createObjectURL(data));
    } catch {
      if (!controller.signal.aborted) setState('error');
    } finally { abort.current = null; }
  }, { disabled: state === 'loading' });
}

export function MemberSupportChat() {
  const { id } = useParams();
  const [state, setState] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [older, setOlder] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState('');
  const thread = useRef(Number(id) || 0);
  const latest = useRef(0);
  const read = useRef(0);
  const requestId = useRef('');
  const recorder = useRef(null);
  const mounted = useRef(false);
  const sync = useRef(null);
  const history = useRef(null);
  const typed = useRef(0);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    let running = false;
    async function load() {
      if (!isVisible() || !active || running) return;
      running = true;
      try {
        if (!thread.current) thread.current = (await request('', { method: 'POST' })).id;
        if (!active) return;
        const after = latest.current;
        const result = await request('/' + thread.current, { query: after ? { after } : undefined });
        if (!active) return;
        setState(result);
        if (!after) setOlder(result.hasOlder);
        if (result.messages.length) {
          const pane = history.current;
          const nearEnd = !pane || pane.scrollHeight - pane.scrollTop - pane.clientHeight < 100;
          latest.current = result.messages.at(-1).id;
          setMessages(current => [...current, ...result.messages.filter(message => !current.some(row => row.id === message.id))]);
          if (nearEnd) requestAnimationFrame(() => { if (history.current) history.current.scrollTop = history.current.scrollHeight; });
        }
        if (result.support.unread && latest.current > read.current) {
          const through = latest.current;
          await request('/' + thread.current + '/read', { method: 'POST', body: { through } });
          read.current = through;
        }
      } catch (failure) { if (active) setError(failure.message || 'Could not load support chat.'); }
      finally { running = false; }
    }
    sync.current = load;
    void load();
    const timer = setInterval(() => { if (thread.current) void load(); }, 4000);
    return () => {
      active = false;
      mounted.current = false;
      clearInterval(timer);
      if (recorder.current?.state === 'recording') recorder.current.stop();
      recorder.current?.stream.getTracks().forEach(track => track.stop());
    };
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (busy || recording || !thread.current || (!text.trim() && !file)) return;
    setBusy(true);
    setError('');
    try {
      requestId.current ||= crypto.randomUUID();
      let body = { text: text.trim(), requestId: requestId.current };
      if (file) {
        if (file.size > state.support.maxAttachmentMb * 1024 * 1024) throw new Error('This file exceeds the support attachment limit.');
        const kind = file.type.startsWith('image/') ? 'image' : 'voice';
        body = new FormData();
        body.append('text', text.trim());
        body.append('requestId', requestId.current);
        body.append('kind', kind);
        body.append('file', file);
      }
      await request('/' + thread.current + '/messages', { method: 'POST', body });
      if (!mounted.current) return;
      setText('');
      setFile(null);
      requestId.current = '';
      await sync.current();
    } catch (failure) { if (mounted.current) setError(failure.message || 'Could not send your message.'); }
    finally { if (mounted.current) setBusy(false); }
  }

  async function record() {
    if (recording) {
      if (recorder.current?.state === 'recording') recorder.current.stop();
      return;
    }
    setError('');
    setRecording(true);
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) { stream.getTracks().forEach(track => track.stop()); return; }
      const active = new MediaRecorder(stream);
      recorder.current = active;
      const chunks = [];
      const limit = setTimeout(() => { if (active.state === 'recording') active.stop(); }, 60_000);
      active.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      active.onstop = () => {
        clearTimeout(limit);
        stream.getTracks().forEach(track => track.stop());
        if (!mounted.current) return;
        const mime = active.mimeType.split(';')[0] || 'audio/webm';
        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
        if (chunks.length) setFile(new File(chunks, 'voice.' + ext, { type: mime }));
        requestId.current = '';
        setRecording(false);
      };
      active.start();
    } catch (failure) {
      stream?.getTracks().forEach(track => track.stop());
      if (mounted.current) {
        setRecording(false);
        setError(failure.message || 'Could not record your voice note.');
      }
    }
  }

  const support = state?.support;
  return h('main', { className: 'sc-page sc-member-web' },
    h('section', { className: 'sc-card sc-conversation' },
      h('header', { className: 'sc-top' }, h('div', null, h(Link, { to: '/app/chats' }, '‹ Chats'), h('h1', null, support?.name || 'Ixoya Support')),
        h('span', { className: 'sc-chip' }, support?.online ? 'Online · Official support' : 'Offline · Official support')),
      h('div', { className: 'sc-history', ref: history, role: 'log', 'aria-label': 'Support conversation' },
        older && button('Load earlier messages', async () => {
          if (busy) return;
          setBusy(true);
          try {
            const result = await request('/' + thread.current, { query: { before: messages[0].id } });
            setOlder(result.hasOlder);
            setMessages(current => [...result.messages.filter(row => !current.some(prior => prior.id === row.id)), ...current]);
          } catch (failure) { setError(failure.message); }
          finally { setBusy(false); }
        }),
        !state && !error && h('p', null, 'Opening support chat…'),
        messages.map(message => h('article', { key: message.id, className: 'sc-message' + (message.author === 'user' ? ' sc-admin' : '') },
          h('div', null, message.text),
          message.attachment && h(Media, { message }),
          h('small', null, format(message.createdAt), message.author === 'user' ? message.id <= state?.adminReadId ? ' · Read' : ' · Sent' : ''))),
        state?.typing && h('small', null, 'Support is typing…')),
      h('small', null, 'Free support · Keep passwords, one-time codes and payment details private.'),
      error && h('div', { role: 'alert', className: 'sc-error' }, error, ' ', button('Retry connection', () => { setError(''); void sync.current(); })),
      support?.enabled && h('form', { className: 'sc-compose', onSubmit: submit },
        h('textarea', { 'aria-label': 'Message support', placeholder: 'Message support', maxLength: 5000, disabled: busy,
          value: text, onChange: event => {
            setText(event.target.value);
            requestId.current = '';
            if (event.target.value.trim() && Date.now() - typed.current > 5000) {
              typed.current = Date.now();
              void request('/' + thread.current + '/typing', { method: 'POST' }).catch(() => {});
            }
          } }),
        h('div', { className: 'sc-actions' },
          support.attachments.includes('image') && h('input', { key: file ? 'attached' : 'empty', 'aria-label': 'Attach photo', type: 'file', accept: 'image/jpeg,image/png,image/webp',
            disabled: busy || recording, onChange: event => { setFile(event.target.files[0] ?? null); requestId.current = ''; } }),
          support.attachments.includes('voice') && typeof MediaRecorder !== 'undefined' && button(recording ? 'Stop recording' : 'Record voice', record, { disabled: busy }),
          file && button('Remove ' + file.name, () => { setFile(null); requestId.current = ''; }, { disabled: busy }),
          h('button', { type: 'submit', disabled: busy || recording || (!text.trim() && !file) }, busy ? 'Sending?' : 'Send')))));
}
