<!doctype html>
<html lang="en-IN">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{{ $document['title'] }} | Ixoya</title>
  <meta name="description" content="{{ $document['summary'] }}">
  <meta name="theme-color" content="#1b1029"><meta name="robots" content="index, follow">
  <link rel="canonical" href="{{ url('/'.$page) }}">
  <link rel="icon" href="{{ asset('favicon.ico') }}">
  <link rel="stylesheet" href="{{ asset('css/policies.css') }}?v=20261123">
</head>
<body class="ix-policy-body">
  <a href="#main-content" class="ix-skip">Skip to content</a>
  <header class="ix-policy-header"><a href="{{ url('/') }}" class="ix-policy-brand" aria-label="Ixoya home"><img src="{{ asset('ixoya-wordmark.png') }}" alt="Ixoya" width="96" height="48"></a><nav aria-label="Main navigation"><a href="{{ url('/about') }}">About</a><a href="{{ url('/pricing') }}">Pricing</a><a href="{{ url('/contact') }}">Contact</a><a href="{{ url('/login') }}" class="ix-login">Member login</a></nav></header>
  <main id="main-content" class="ix-policy-main">
    <div class="ix-policy-intro"><p class="ix-eyebrow">Ixoya · Business &amp; policies · 18+</p><h1>{{ $document['title'] }}</h1><p class="ix-policy-summary">{{ $document['summary'] }}</p><p class="ix-updated">Last updated: {{ $document['updated'] ?? '23 November 2026' }} · Applies to Ixoya website and app</p></div>
    <div class="ix-policy-layout">
      <aside class="ix-policy-sidebar"><nav aria-label="On this page"><strong>On this page</strong>@foreach($document['sections'] as $section)<a href="#section-{{ $loop->index }}">{{ $section['title'] }}</a>@endforeach @if(in_array($page, ['pricing','payment','earnings'], true))<a href="#current-pricing">Current prices &amp; revenue share</a>@endif</nav><a href="{{ url('/contact') }}" class="ix-help-card">Need help?<br><strong>Contact Ixoya support</strong></a></aside>
      <article class="ix-policy-article">
        @foreach($document['sections'] as $section)
          <section id="section-{{ $loop->index }}"><h2>{{ $section['title'] }}</h2>@foreach($section['paragraphs'] ?? [] as $paragraph)<p>{{ $paragraph }}</p>@endforeach
          @if(isset($section['items']))<ul>@foreach($section['items'] as $item)<li>{{ $item }}</li>@endforeach</ul>@endif
          @if(isset($section['links']))<div class="ix-related">@foreach($section['links'] as $path => $label)<a href="{{ str_starts_with($path, 'mailto:') ? $path : url($path) }}">{{ $label }}</a>@endforeach</div>@endif</section>
        @endforeach
        @if(in_array($page, ['contact','grievance'], true))
          <section class="ix-contact-details"><h2>Contact details</h2><dl><dt>Service / operator</dt><dd>Ixoya / {{ $business['operator'] }}@if($business['entity_type']) ({{ $business['entity_type'] }})@endif</dd><dt>Business contact</dt><dd>{{ $business['contact_name'] }}</dd><dt>Email</dt><dd><a href="mailto:{{ $business['support_email'] }}">{{ $business['support_email'] }}</a></dd><dt>Business correspondence address</dt><dd><address>{{ $business['address'] }}</address></dd>@if($business['phone'])<dt>Phone</dt><dd><a href="tel:{{ preg_replace('/[^+0-9]/', '', $business['phone']) }}">{{ $business['phone'] }}</a></dd>@endif @if($business['support_hours'])<dt>Support hours (India time)</dt><dd>{{ $business['support_hours'] }}</dd>@endif @if($business['grievance_name'])<dt>Grievance contact</dt><dd>{{ $business['grievance_name'] }} · <a href="mailto:{{ $business['support_email'] }}?subject=Grievance">{{ $business['support_email'] }}</a></dd>@endif</dl><p>Email and in-app tickets are the published support channels. Support is not an emergency service.</p></section>
        @endif
        @if($page === 'refund' && ($business['refund_review_days'] || $business['refund_initiation_days']))<section><h2>Published processing targets</h2>@if($business['refund_review_days'])<p>Refund review target: {{ $business['refund_review_days'] }} business days after receiving the necessary information.</p>@endif @if($business['refund_initiation_days'])<p>Approved refunds are submitted to the payment provider within {{ $business['refund_initiation_days'] }} business days of approval. Bank credit takes additional time.</p>@endif</section>@endif
        @if($page === 'earnings' && $business['withdrawal_review_days'])<section><h2>Withdrawal processing target</h2><p>Review target: {{ $business['withdrawal_review_days'] }} business days after a complete request. Bank transfer time is additional; payment is not instant.</p></section>@endif
        @if(in_array($page, ['pricing','payment','earnings'], true)) @include('policies.pricing') @endif
        <section class="ix-policy-contact"><h2>Questions about this policy?</h2><p>Email <a href="mailto:{{ $business['support_email'] ?? 'info@ixoya.com' }}">{{ $business['support_email'] ?? 'info@ixoya.com' }}</a>. For unresolved issues, use the <a href="{{ url('/grievance') }}">grievance escalation route</a>.</p></section>
      </article>
    </div>
  </main>
  @include('partials.policy-footer')
</body>
</html>
