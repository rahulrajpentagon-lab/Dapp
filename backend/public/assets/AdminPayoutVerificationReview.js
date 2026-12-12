import { withdrawalAdminApi, $ as loadModule, Z as reactModule, G as jsxModule } from './index-ixoya-no-otp-20261125.js?v=20261211-chat-exact';

const React = loadModule(reactModule(), 1);
const jsx = jsxModule();

function ReviewDialog({ children, onClose, title = 'Payout verification', portrait = true }) {
  const ref = React.useRef(null);
  React.useEffect(() => {
    ref.current?.showModal();
  }, []);

  return jsx.jsxs('dialog', {
    ref,
    className: portrait ? 'ix-admin-dialog ix-portrait' : 'ix-admin-dialog',
    'aria-label': title,
    onClose,
    children: [
      jsx.jsxs('header', {
        children: [
          jsx.jsx('h2', { style: { margin: 0 }, children: title }),
          jsx.jsx('button', { type: 'button', className: 'ix-button', onClick: onClose, children: 'Close' }),
        ],
      }),
      children,
    ],
  });
}

function ReviewVideo({ verification }) {
  return jsx.jsxs('div', {
    children: [
      jsx.jsxs('p', { children: ['Expected numbers ', jsx.jsx('strong', { children: (verification.digits ?? []).join(' ') })] }),
      jsx.jsx('video', {
        key: verification.url, src: verification.url, controls: true, playsInline: true, preload: 'metadata',
        style: { display: 'block', width: '100%', maxHeight: '55dvh' },
      }),
    ],
  });
}

export function MemberVerification({ memberId, onVerified }) {
  const [open, setOpen] = React.useState(false);
  const [member, setMember] = React.useState(null);
  const [payout, setPayout] = React.useState(null);
  const [history, setHistory] = React.useState([]);
  const [reason, setReason] = React.useState('');
  const [score, setScore] = React.useState(80);
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const endpoint = '/admin/users/' + memberId;
  const verified = member?.verified === 'Verified' || member?.verified === true;
  const alreadyRejected = member?.selfieStatus === 'Action required'
    && (!member.verifications?.length || member.verifications[0].status === 'rejected');

  async function view() {
    setMember(null);
    setPayout(null);
    setHistory([]);
    setReason('');
    setError('');
    setOpen(true);
    setBusy(true);
    try {
      const [profile, payoutReview] = await Promise.all([
        withdrawalAdminApi(endpoint + '/review'),
        withdrawalAdminApi(endpoint + '/payout-verification'),
      ]);
      setMember(profile.user);
      setHistory(profile.reviews);
      setPayout(payoutReview);
      const nextScore = Number(profile.user?.verificationScore ?? profile.user?.verificationFaceScore ?? 80);
      setScore(Number.isFinite(nextScore) ? Math.max(0, Math.min(100, nextScore)) : 80);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(decision) {
    if (busy || !member || verified) return;
    setBusy(true);
    setError('');
    try {
      const { user, reviews } = await withdrawalAdminApi(endpoint + '/review', {
        method: 'POST',
        body: {
          decision, reason: decision === 'rejected' ? reason.trim() : null,
          selfieStatus: member.selfieStatus ?? null, attemptId: member.verifications?.[0]?.id ?? null,
          verificationScore: decision === 'approved' ? Math.max(0, Math.min(100, Number(score) || 80)) : null,
        },
      });
      setMember(user);
      setHistory(reviews);
      setReason('');
      onVerified?.(user);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  async function reviewPayout(status) {
    if (busy || (status !== 'reverify' && payout?.withdrawal?.status !== 'pending')) return;
    if (status === 'reverify' && !window.confirm('Require a new video before the member’s next withdrawal?')) return;
    setBusy(true);
    setError('');
    try {
      let result;
      if (status === 'reverify') {
        result = await withdrawalAdminApi(endpoint + '/payout-reverification', { method: 'POST' });
      } else {
        await withdrawalAdminApi('/admin/withdrawals/' + payout.withdrawal.id, {
          method: 'PATCH', body: { status, expectedStatus: 'pending', ...(status === 'rejected' ? { adminNote: reason.trim() } : {}) },
        });
        result = await withdrawalAdminApi(endpoint + '/payout-verification');
      }
      setPayout(result);
      onVerified?.({ ...member, payoutVerification: result.payoutVerification });
      setReason('');
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  const details = member ? [
    ['Member ID', member.id], ['Name', member.name], ['Email', member.email], ['Phone', member.phone],
    ['Gender', member.gender], ['Age', member.age], ['Date of birth', member.dob],
    ['Marital status', member.maritalStatus], ['Location', [member.city, member.state, member.country].filter(Boolean).join(', ')],
    ['Languages', member.languages?.join(', ')], ['Education', member.education], ['Occupation', member.occupation || member.job],
    ['Interests', member.interests?.join(', ')], ['Bio', member.bio], ['Joined', member.joined],
    ['Account status', member.status], ['Registration', member.registrationComplete ? 'Complete' : 'Incomplete'],
    ['Bank account holder', member.legalName], ['Bank', member.bankName],
    ['Account number', member.accountNumber ? 'Ending in ' + String(member.accountNumber).slice(-4) : null],
    ['IFSC', member.ifsc],
    ['Selfie review', member.verificationStatus], ['Detected gender', member.verificationDetectedGender],
    ['Submitted', member.verificationAt ? new Date(member.verificationAt).toLocaleString() : null],
  ] : [];

  return jsx.jsxs(React.Fragment, { children: [
    jsx.jsx('button', { type: 'button', className: 'btn btn-soft', onClick: view, disabled: busy, children: 'Review verification' }),
    open ? jsx.jsx(ReviewDialog, {
      title: 'Verify member',
      portrait: false,
      onClose: () => setOpen(false),
      children: jsx.jsxs(React.Fragment, { children: [
        error ? jsx.jsx('p', { role: 'alert', className: 'field-error', children: error }) : null,
        !member && busy ? jsx.jsx('p', { role: 'status', children: 'Loading member and verification details…' }) : null,
        member ? jsx.jsxs(React.Fragment, { children: [
          jsx.jsx('p', { role: 'status', children: verified ? 'Verified' : alreadyRejected ? 'Action required' : 'Under verification' }),
          jsx.jsx('dl', { children: details.filter(([, value]) => value != null && value !== '').map(([label, value]) =>
            jsx.jsxs('div', { children: [jsx.jsx('dt', { children: label }), jsx.jsx('dd', { children: value })] }, label)) }),
          jsx.jsx('h3', { children: 'Registration evidence' }),
          member.verificationSnapshotUrl
            ? jsx.jsx('img', { src: member.verificationSnapshotUrl, alt: 'Verification selfie', style: { width: '100%', maxWidth: 240 } })
            : jsx.jsx('p', { children: 'No registration selfie submitted.' }),
          member.verificationVideoUrl ? jsx.jsx('video', {
            src: member.verificationVideoUrl, controls: true, playsInline: true, preload: 'metadata',
            style: { width: '100%', maxHeight: '55dvh' },
          }) : null,
          jsx.jsx('h3', { children: 'Withdrawal verification video' }),
          payout?.withdrawal?.verification
            ? jsx.jsx(ReviewVideo, { verification: payout.withdrawal.verification })
            : jsx.jsx('p', { children: 'No withdrawal video submitted.' }),
          payout?.withdrawal ? jsx.jsxs('p', { children: ['Withdrawal status ', payout.withdrawal.status] }) : null,
          !verified ? jsx.jsxs('label', {
            children: ['Verification score (0–100)', jsx.jsx('input', {
              className: 'ix-control', type: 'number', min: 0, max: 100, value: score,
              onChange: event => setScore(Number(event.target.value)),
              style: { maxWidth: 120, marginLeft: 8 },
            })],
          }) : verified ? jsx.jsxs('p', {
            children: ['Verification score ', jsx.jsx('strong', { children: member.verificationScore ?? '—' })],
          }) : null,
          (!verified && !alreadyRejected) || payout?.withdrawal?.status === 'pending' ? jsx.jsxs('label', {
            children: ['Reason for rejection', jsx.jsx('textarea', {
              className: 'ix-control', value: reason, maxLength: 500, onChange: event => setReason(event.target.value),
            })],
          }) : null,
          jsx.jsxs('div', { className: 'ix-row-actions', children: [
            !verified ? jsx.jsx('button', {
              type: 'button', className: 'ix-button ix-primary', disabled: busy, onClick: () => verify('approved'),
              children: 'Approve profile',
            }) : null,
            !verified && !alreadyRejected ? jsx.jsx('button', {
              type: 'button', className: 'ix-button ix-danger', disabled: busy || !reason.trim(),
              onClick: () => verify('rejected'), children: 'Reject profile',
            }) : null,
            payout?.withdrawal?.status === 'pending' ? jsx.jsxs(React.Fragment, { children: [
              jsx.jsx('button', { type: 'button', className: 'ix-button ix-primary', disabled: busy,
                onClick: () => reviewPayout('approved'), children: 'Approve withdrawal verification' }),
              jsx.jsx('button', { type: 'button', className: 'ix-button ix-danger', disabled: busy || !reason.trim(),
                onClick: () => reviewPayout('rejected'), children: 'Reject withdrawal verification' }),
            ] }) : null,
            payout?.verified && payout.withdrawal?.status !== 'pending' ? jsx.jsx('button', {
              type: 'button', className: 'ix-button', disabled: busy,
              onClick: () => reviewPayout('reverify'), children: 'Request new withdrawal video',
            }) : null,
          ] }),
          history.length ? jsx.jsxs('details', { children: [
            jsx.jsx('summary', { children: 'Profile review history' }),
            jsx.jsx('ul', { children: history.map((item, index) => jsx.jsx('li', {
              children: [item.created_at, item.actor, item.decision, item.reason].filter(Boolean).join(' · '),
            }, index)) }),
          ] }) : null,
        ] }) : null,
      ] }),
    }) : null,
  ] });
}

export function WithdrawalVideoReview({ verification }) {
  const [open, setOpen] = React.useState(false);
  return jsx.jsxs(React.Fragment, {
    children: [
      jsx.jsx('button', { type: 'button', className: 'ix-button', onClick: () => setOpen(true), children: 'View video' }),
      open ? jsx.jsx(ReviewDialog, { onClose: () => setOpen(false), children: jsx.jsx(ReviewVideo, { verification }) }) : null,
    ],
  });
}

export function MemberPayoutStatus({ memberId, verification, showAction = true }) {
  const [current, setCurrent] = React.useState(verification);
  React.useEffect(() => setCurrent(verification), [verification]);
  const status = {
    pending: 'Verification in progress',
    verified: 'Verified',
    reverification_required: 'Reverification required',
    rejected: 'Rejected',
    cancelled: 'Cancelled',
  }[current?.status] ?? 'Video submitted';

  return jsx.jsxs('div', {
    style: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
    children: [
      jsx.jsx('span', { className: 'chip ' + (current?.status === 'verified' ? 'ok' : 'muted'), role: 'status', children: status }),
      showAction ? jsx.jsx(MemberPayoutReview, { memberId, label: 'View video', onReview: result => setCurrent(result.payoutVerification) }) : null,
    ],
  });
}

export function MemberPayoutReview({ memberId, label = 'Payout verification', onReview }) {
  const [open, setOpen] = React.useState(false);
  const [data, setData] = React.useState(null);
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const fetchReview = () => withdrawalAdminApi('/admin/users/' + memberId + '/payout-verification');
  const applyReview = result => {
    setData(result);
    onReview?.(result);
  };
  const view = async () => {
    setError('');
    setData(null);
    setOpen(true);
    try { applyReview(await fetchReview()); }
    catch (cause) { setError(cause.message); }
  };
  const update = async status => {
    if (busy) return;
    const prompt = {
      reverify: 'Require a new video the next time this member requests a withdrawal?',
      approved: 'Approve this withdrawal verification?',
      rejected: 'Reject this withdrawal verification?',
    }[status];
    if (prompt && !window.confirm(prompt)) return;
    setBusy(true);
    setError('');
    try {
      if (status === 'reverify') {
        applyReview(await withdrawalAdminApi('/admin/users/' + memberId + '/payout-reverification', { method: 'POST' }));
      } else {
        await withdrawalAdminApi('/admin/withdrawals/' + data.withdrawal.id, { method: 'PATCH', body: { status } });
        applyReview(await fetchReview());
      }
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  };
  const pending = data?.withdrawal?.status === 'pending';
  return jsx.jsxs(React.Fragment, {
    children: [
      jsx.jsx('button', { type: 'button', className: 'btn btn-soft', onClick: view, children: label }),
      open ? jsx.jsx(ReviewDialog, { onClose: () => setOpen(false), children: jsx.jsxs(React.Fragment, {
        children: [
          error ? jsx.jsx('p', { role: 'alert', className: 'field-error', children: error }) : null,
          data ? jsx.jsx('p', { role: 'status', children: pending ? 'Verification in progress' : data.verified ? 'Verified' : data.reverificationRequired ? 'Reverification required' : 'No video submitted' })
            : !error ? jsx.jsx('p', { role: 'status', children: 'Loading verification…' }) : null,
          data?.withdrawal?.verification ? jsx.jsx(ReviewVideo, { verification: data.withdrawal.verification }) : null,
          jsx.jsxs('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 16 }, children: [
            pending ? jsx.jsxs(React.Fragment, { children: [
              jsx.jsx('button', { type: 'button', className: 'btn btn-primary', disabled: busy, onClick: () => update('approved'), children: 'Approve verification' }),
              jsx.jsx('button', { type: 'button', className: 'btn btn-danger', disabled: busy, onClick: () => update('rejected'), children: 'Reject verification' }),
            ] }) : null,
            data?.verified && !pending ? jsx.jsx('button', { type: 'button', className: 'btn btn-soft', disabled: busy, onClick: () => update('reverify'), children: 'Request reverification' }) : null,
          ] }),
        ],
      }) }) : null,
    ],
  });
}
