<!DOCTYPE html>
<html lang="en-IN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>Ixoya · Secure checkout</title>
  <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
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
    <h1 style="font-size:1.25rem;margin:0 0 8px">Opening Razorpay…</h1>
    <p class="muted">Complete payment securely. You will return to Ixoya after checkout.</p>
    <p class="muted">Adult friendship, matchmaking and paid conversations. Eligible women communicators can earn a revenue share; a recharge does not guarantee a reply or match.</p>
    <p class="muted"><a style="color:#ffc5df" target="_blank" rel="noopener" href="/pricing">Pricing</a> ? <a style="color:#ffc5df" target="_blank" rel="noopener" href="/payment">Payments</a> ? <a style="color:#ffc5df" target="_blank" rel="noopener" href="/refund">Refunds</a> ? <a style="color:#ffc5df" target="_blank" rel="noopener" href="/terms">Terms</a> ? <a style="color:#ffc5df" target="_blank" rel="noopener" href="/privacy">Privacy</a> ? <a style="color:#ffc5df" target="_blank" rel="noopener" href="/contact">Support</a></p>
    <p id="err" class="err" hidden></p>
  </div>
  <script>
    (function () {
      var params = new URLSearchParams(window.location.search);
      var keyId = params.get('key_id') || '';
      var orderId = params.get('order_id') || '';
      var receipt = params.get('receipt') || '';
      var amount = Number(params.get('amount') || 0);
      var name = params.get('name') || 'Ixoya';
      var description = params.get('description') || 'Ixoya wallet recharge';
      var prefillName = params.get('prefill_name') || '';
      var prefillEmail = params.get('prefill_email') || '';
      var returnUrl = params.get('return_url') || '/app/pay';
      var err = document.getElementById('err');

      function fail(message) {
        err.hidden = false;
        err.textContent = message || 'Checkout failed to open.';
      }

      function goBack(extra) {
        try {
          var url = new URL(returnUrl, window.location.origin);
          if (extra) {
            Object.keys(extra).forEach(function (k) {
              if (extra[k]) url.searchParams.set(k, extra[k]);
            });
          }
          window.location.replace(url.toString());
        } catch (e) {
          window.location.replace('/app/pay');
        }
      }

      if (!keyId || !orderId || !amount || typeof Razorpay !== 'function') {
        fail('Missing payment session.');
        return;
      }

      try {
        var rzp = new Razorpay({
          key: keyId,
          amount: amount,
          currency: 'INR',
          name: name,
          description: description,
          order_id: orderId,
          prefill: {
            name: prefillName,
            email: prefillEmail
          },
          theme: { color: '#ff2f78' },
          handler: function (response) {
            goBack({
              rzp_order: receipt || orderId,
              razorpay_order_id: response.razorpay_order_id || orderId,
              razorpay_payment_id: response.razorpay_payment_id || '',
              razorpay_signature: response.razorpay_signature || ''
            });
          },
          modal: {
            ondismiss: function () {
              goBack({ rzp_order: receipt || orderId, rzp_cancelled: '1' });
            }
          }
        });
        rzp.on('payment.failed', function () {
          goBack({ rzp_order: receipt || orderId, rzp_failed: '1' });
        });
        rzp.open();
      } catch (e) {
        fail((e && e.message) ? e.message : 'Checkout failed to open.');
      }
    })();
  </script>
</body>
</html>
