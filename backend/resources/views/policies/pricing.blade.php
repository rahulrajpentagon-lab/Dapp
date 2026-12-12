<section id="current-pricing">
  <h2>Current prices &amp; revenue share</h2>
  @if($pricing)
    @php
      $rates = $pricing['rates'];
      $number = static fn ($value) => rtrim(rtrim(number_format((float) $value, 4, '.', ','), '0'), '.');
      $money = static fn ($value) => '₹'.number_format((float) $value, 2, '.', ',');
    @endphp
    <p>These figures come from the same server billing settings and wallet recharge options used by the app. Recharge prices are in Indian Rupees (INR). The current billing reference is {{ $money($rates['coinPriceInr']) }} per wallet credit; the balance added for a recharge may vary by offer.</p>
    <h3>Wallet recharge options</h3>
    <div class="ix-table-scroll" role="region" aria-label="Wallet recharge prices" tabindex="0"><table><thead><tr><th scope="col">Recharge option</th><th scope="col">Wallet credits added</th><th scope="col">Recharge amount (INR)</th></tr></thead><tbody>@foreach($pricing['packs'] as $pack)<tr><th scope="row">{{ $pack['label'] }}</th><td>{{ $number($pack['coins']) }}</td><td>{{ $money($pack['price']) }}</td></tr>@endforeach</tbody></table></div>
    <h3>Usage charges</h3>
    <div class="ix-table-scroll" role="region" aria-label="Conversation usage charges" tabindex="0"><table><thead><tr><th scope="col">Service</th><th scope="col">Wallet credits charged</th><th scope="col">INR reference value</th><th scope="col">Status</th></tr></thead><tbody>
      <tr><th scope="row">Text message sent by a male member</th><td>{{ $number($rates['messageCoins']) }} / message</td><td>{{ $money($rates['messagePriceInr']) }}</td><td>{{ $rates['services']['messageEnabled'] ? 'Enabled' : 'Temporarily disabled' }}</td></tr>
      <tr><th scope="row">Photo message sent by a male member</th><td>{{ $number($rates['imageMessageCoins']) }} / photo</td><td>{{ $money($rates['imageMessagePriceInr']) }}</td><td>Subject to messaging access</td></tr>
      <tr><th scope="row">Connected audio call</th><td>{{ $number($rates['audioCoinsPerSec']) }} / second ({{ $number($rates['audioCoinsPerMin']) }} / minute)</td><td>₹{{ $number($rates['audioPricePerSecInr']) }} / second</td><td>{{ $rates['services']['audioEnabled'] ? 'Enabled' : 'Temporarily disabled' }}</td></tr>
      <tr><th scope="row">Connected video call</th><td>{{ $number($rates['videoOpenCoinsPerSec']) }} / second ({{ $number($rates['videoOpenCoinsPerMin']) }} / minute)</td><td>₹{{ $number($rates['videoOpenPricePerSecInr']) }} / second</td><td>{{ $rates['services']['videoEnabled'] ? 'Enabled' : 'Temporarily disabled' }}</td></tr>
    </tbody></table></div>
    <p>In a male–female conversation, the male member pays for chargeable messages and connected calls; women do not spend wallet credits under the current model. Call billing uses recorded connected duration and billing ticks, rounded in the ledger. A minimum balance may be required to connect. A one-minute figure is a comparison, not a separate per-minute billing rule.</p>
    <h3>Communicator share and Ixoya commission</h3>
    <p>The current split is <strong>{{ $number($pricing['split']['womanSharePct']) }}% to the eligible woman communicator</strong> and <strong>{{ $number($pricing['split']['adminCommissionPct']) }}% to Ixoya</strong> of the recorded gross eligible conversation value. For ₹100 of eligible gross value, that is {{ $money($pricing['split']['womanSharePct']) }} and {{ $money($pricing['split']['adminCommissionPct']) }}, respectively. This is an illustration of the split, not guaranteed earnings or a promise that a recharge is paid out immediately.</p>
    <p>The withdrawal minimum is <strong>{{ $money($pricing['minimumWithdrawal']) }}</strong> of available earnings. Recorded earnings, pending requests and paid withdrawals are shown separately. Bank details and review are required; customer wallet balances cannot be withdrawn as cash.</p>
    <p>Rates and shares are configurable. Check the current figures before each paid interaction. INR usage values use the billing reference credit value; your effective recharge cost may differ by pack. The checkout amount is the amount payable for the selected pack. No separate tax amount is represented here; applicable tax treatment and any additional charge must be disclosed before payment. Request a transaction receipt or tax invoice, where applicable, from support.</p>
  @else
    <div class="ix-notice" role="status"><p>Current prices could not be retrieved. We are not displaying estimated or sample prices. Please check the recharge screen or contact support before making a payment.</p></div>
  @endif
  <div class="ix-related"><a href="{{ url('/payment') }}">How payments work</a><a href="{{ url('/refund') }}">Refund conditions</a><a href="{{ url('/earnings') }}">Earnings and withdrawals</a></div>
</section>
