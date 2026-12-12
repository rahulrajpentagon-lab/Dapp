<footer class="ix-policy-footer" aria-label="Business information and policies">
  <div class="ix-policy-footer-inner">
    <div>
      <a class="ix-policy-brand" href="{{ url('/') }}">Ixoya</a>
      <p>Friendship, matchmaking and paid online conversations. Adults aged 18 and over only.</p>
      <p>Operated by {{ config('business.operator') }}@if(config('business.entity_type')) · {{ config('business.entity_type') }}@endif. Business contact: {{ config('business.contact_name') }}.</p>
      <address>{{ config('business.address') }}</address>
      <a href="mailto:{{ config('business.support_email') }}">{{ config('business.support_email') }}</a>
      @if(config('business.phone'))<p><a href="tel:{{ preg_replace('/[^+0-9]/', '', config('business.phone')) }}">{{ config('business.phone') }}</a></p>@endif
    </div>
    <nav aria-label="Policies and support">
      <a href="{{ url('/about') }}">About Us</a><a href="{{ url('/contact') }}">Contact Us</a>
      <a href="{{ url('/pricing') }}">Pricing</a><a href="{{ url('/earnings') }}">Communicator Earnings</a>
      <a href="{{ url('/terms') }}">Terms &amp; Conditions</a><a href="{{ url('/privacy') }}">Privacy Policy</a>
      <a href="{{ url('/refund') }}">Refund &amp; Cancellation</a><a href="{{ url('/payment') }}">Payment Policy</a>
      <a href="{{ url('/safety') }}">Safety Guidelines</a><a href="{{ url('/guidelines') }}">Community Guidelines</a>
      <a href="{{ url('/child-safety') }}">Child Safety Standards</a>
      <a href="{{ url('/grievance') }}">Grievance Contact</a><a href="{{ url('/delete-account') }}">Delete Account</a>
    </nav>
  </div>
  <p class="ix-policy-footer-note">Paying for conversations does not guarantee a reply, relationship or match. Communicators may earn from eligible paid interactions. Payment-provider availability does not imply endorsement or approval of Ixoya.</p>
</footer>
