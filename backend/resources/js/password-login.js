// Login component for the retained React bundle. Uses its existing React, router,
// API, session, and design components; scripts/build_password_login.py installs it.
function Io() {
  const {setSession} = si();
  const {requestOtp: adminOtp, login: adminLogin} = $r();
  const navigate = ft();
  const [step, setStep] = _.useState('email');
  const [email, setEmail] = _.useState('');
  const [method, setMethod] = _.useState('otp');
  const [code, setCode] = _.useState('');
  const [password, setPassword] = _.useState('');
  const [confirmation, setConfirmation] = _.useState('');
  const [message, setMessage] = _.useState('');
  const [busy, setBusy] = _.useState(false);
  const [sent, setSent] = _.useState(false);
  const [cooldown, setCooldown] = _.useState(0);
  const [pending, setPending] = _.useState(null);
  const lock = _.useRef(false);
  const h = R.jsx, hs = R.jsxs;
  const normalizedEmail = email.trim().toLowerCase();
  const isAdmin = tr(normalizedEmail);
  _.useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(value => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  const finish = response => {
    setPassword(''); setConfirmation(''); setPending(null);
    setSession(response.token, response.user);
    navigate(response.registrationComplete ? '/app/home' : '/register', {replace: true});
  };
  const run = async action => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setMessage('');
    try { await action(); }
    catch (error) { setMessage(error instanceof Error ? [error.message, ...Object.values(error.errors || {}).flat()].filter(Boolean).join(' ') : 'Please try again.'); }
    finally { lock.current = false; setBusy(false); }
  };
  const sendCode = () => run(async () => {
    const response = isAdmin ? await adminOtp(er) : await ei(normalizedEmail, 'login');
    if (response && response.mailed === false) {
      setSent(false); setCode(''); setCooldown(0);
      throw new Error(isAdmin
        ? 'Could not deliver the admin code. Retry or contact support.'
        : 'Could not deliver the verification email. Retry or contact support.');
    }
    setSent(true); setCode(''); setCooldown(45);
    setMessage('A new code was sent to your email.');
  });
  const submit = event => {
    event.preventDefault();
    if (step === 'email') {
      setMessage(''); setStep('credentials'); setMethod('otp'); return;
    }
    if (step === 'setup') {
      run(async () => {
        await B('/auth/password', {method: 'PUT', token: pending.token, body: {password, password_confirmation: confirmation}});
        finish(pending);
      });
      return;
    }
    if (method === 'otp' && !sent) { sendCode(); return; }
    run(async () => {
      if (isAdmin) {
        await adminLogin(er, code); navigate('/admin', {replace: true}); return;
      }
      const response = await B(method === 'password' ? '/auth/login' : '/auth/verify', {
        method: 'POST', auth: false,
        body: method === 'password' ? {email: normalizedEmail, password} : {email: normalizedEmail, code}
      });
      setPassword(''); setConfirmation('');
      if (method === 'otp' && response.canSetPassword) {
        setPending(response); setStep('setup'); setMessage('Email verified. Set or reset your password for future sign-ins, or continue with OTP only.');
      } else finish(response);
    });
  };
  const input = (id, label, props) => hs('div', {className: 'field', style: {marginTop: 18}, children: [
    h('label', {htmlFor: id, children: label}), h('input', {id, className: 'input', disabled: busy, ...props})
  ]});
  const button = (label, onClick, props = {}) => h('button', {type: 'button', className: 'btn btn-ghost btn-block', disabled: busy, onClick, ...props, children: label});
  const fields = step === 'email' ? [
    h('h2', {className: 'h1', children: 'Sign in'}),
    h('p', {className: 'help', children: 'Enter your email to continue'}),
    input('email', 'Email', {type: 'email', autoComplete: 'username', required: true, maxLength: 255, value: email, placeholder: 'name@example.com', onChange: e => setEmail(e.target.value)})
  ] : step === 'setup' ? [
    h('h2', {className: 'h1', children: 'Set your password'}),
    h('p', {className: 'help', children: normalizedEmail}),
    input('new-password', 'New password', {type: 'password', autoComplete: 'new-password', required: true, minLength: 8, maxLength: 72, value: password, onChange: e => setPassword(e.target.value)}),
    h('p', {className: 'help', children: 'Use at least 8 characters.'}),
    input('password-confirmation', 'Confirm password', {type: 'password', autoComplete: 'new-password', required: true, minLength: 8, maxLength: 72, value: confirmation, onChange: e => setConfirmation(e.target.value)})
  ] : [
    button('Change email', () => {setStep('email'); setSent(false); setCode(''); setPassword(''); setMessage(''); setCooldown(0);}),
    h('h2', {className: 'h1', children: 'Choose how to sign in'}),
    h('p', {className: 'help', style: {overflowWrap: 'anywhere'}, children: normalizedEmail}),
    hs('div', {role: 'group', 'aria-label': 'Sign-in method', style: {display: 'flex', gap: 8, margin: '18px 0'}, children: [
      button('Email OTP', () => {setMethod('otp'); setPassword(''); setMessage('');}, {'aria-pressed': method === 'otp', style: {border: method === 'otp' ? '2px solid currentColor' : undefined}}),
      !isAdmin && button('Password', () => {setMethod('password'); setCode(''); setMessage('');}, {'aria-pressed': method === 'password', style: {border: method === 'password' ? '2px solid currentColor' : undefined}})
    ]}),
    method === 'password' ? input('password', 'Password', {type: 'password', autoComplete: 'current-password', required: true, maxLength: 128, value: password, onChange: e => setPassword(e.target.value)}) : sent ?
      input('otp', 'Email OTP', {type: 'text', inputMode: 'numeric', autoComplete: 'one-time-code', required: true, pattern: isAdmin ? '[0-9]{6}' : '[0-9]{4}', maxLength: isAdmin ? 6 : 4, value: code, placeholder: isAdmin ? '6-digit code' : '4-digit code', onChange: e => setCode(e.target.value.replace(/\D/g, '').slice(0, isAdmin ? 6 : 4))}) :
      h('p', {className: 'help', children: 'Send a one-time code to your email to sign in.'}),
    method === 'password' && button('Forgot password or need to set one?', () => {setMethod('otp'); setPassword(''); setMessage('Sign in with a fresh email OTP to set or reset your password.');}),
    method === 'otp' && sent && button(cooldown ? `Resend in ${cooldown}s` : 'Resend code', sendCode, {disabled: busy || cooldown > 0})
  ];
  return hs('div', {className: 'welcome-page ixoya-romance-bg login-page', children: [
    h(Fo, {}), hs('main', {className: 'login-shell', children: [
      hs('section', {className: 'login-copy animate-in', 'aria-labelledby': 'login-heading', children: [
        h('p', {className: 'reg-badge', children: 'Welcome back'}),
        h('h1', {id: 'login-heading', className: 'login-title', children: 'Sign in to Ixoya'}),
        h('p', {className: 'login-lede', children: 'Sign in with an email OTP or your password.'}),
        h(L, {to: '/register', children: 'Create account'})
      ]}),
      hs('form', {className: 'auth-card surface animate-in', onSubmit: submit, children: [
        ...fields,
        h('div', {role: 'status', 'aria-live': 'polite', children: h(Ea, {message})}),
        h('button', {type: 'submit', className: 'btn btn-primary btn-block', disabled: busy, style: {marginTop: 18}, children: busy ? 'Please wait…' : step === 'email' ? 'Continue' : step === 'setup' ? 'Save password and continue' : method === 'otp' && !sent ? 'Send OTP' : 'Sign in'}),
        step === 'setup' && button('Continue without changing password', () => finish(pending)),
        hs('p', {className: 'help login-legal-links', style: {marginTop: 20, textAlign: 'center'}, children: [h(L, {to: '/terms', children: 'Terms'}), ' · ', h(L, {to: '/privacy', children: 'Privacy'}), ' · ', h(L, {to: '/support', children: 'Support'})]})
      ]})
    ]})
  ]});
}
