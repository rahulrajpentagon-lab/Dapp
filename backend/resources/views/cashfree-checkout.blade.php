<!DOCTYPE html>
<html lang="en-IN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>Ixoya · Secure checkout</title>
  <script src="https://sdk.cashfree.com/js/v3/cashfree.js"></script>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      font-family: Manrope, system-ui, sans-serif;
      background: #12080e;
      color: #f8eef3;
    }
    .box { text-align: center; padding: 24px; max-width: 360px; }
    .muted { opacity: .72; font-size: 14px; line-height: 1.45; }
    .err { color: #ffb4c0; margin-top: 12px; }
  </style>
</head>
<body>
  <div class="box">
    <h1 style="font-size:1.25rem;margin:0 0 8px">Opening Cashfree…</h1>
    <p class="muted">Complete payment securely. You will return to Ixoya after checkout.</p>
    <p class="muted">Adult friendship, matchmaking and paid conversations. Eligible women communicators can earn a revenue share; a recharge does not guarantee a reply or match.</p>
    <p class="muted"><a style="color:#ffc5df" target="_blank" rel="noopener" href="/pricing">Pricing</a> ? <a style="color:#ffc5df" target="_blank" rel="noopener" href="/payment">Payments</a> ? <a style="color:#ffc5df" target="_blank" rel="noopener" href="/refund">Refunds</a> ? <a style="color:#ffc5df" target="_blank" rel="noopener" href="/terms">Terms</a> ? <a style="color:#ffc5df" target="_blank" rel="noopener" href="/privacy">Privacy</a> ? <a style="color:#ffc5df" target="_blank" rel="noopener" href="/contact">Support</a></p>
    <p id="err" class="err" hidden></p>
  </div>
  <script>
    (function () {
      var params = new URLSearchParams(window.location.search);
      var sessionId = params.get('payment_session_id') || '';
      var env = (params.get('env') || 'sandbox').toLowerCase() === 'production' ? 'production' : 'sandbox';
      var err = document.getElementById('err');
      if (!sessionId || typeof Cashfree !== 'function') {
        err.hidden = false;
        err.textContent = 'Missing payment session.';
        return;
      }
      try {
        var cashfree = Cashfree({ mode: env });
        cashfree.checkout({
          paymentSessionId: sessionId,
          redirectTarget: '_self'
        }).catch(function (e) {
          err.hidden = false;
          err.textContent = (e && e.message) ? e.message : 'Checkout failed to open.';
        });
      } catch (e) {
        err.hidden = false;
        err.textContent = (e && e.message) ? e.message : 'Checkout failed to open.';
      }
    })();
  </script>
</body>
</html>
